/**
 * Veracity xAPI HTTP Client
 *
 * Separate from VeracityLRSClient — uses HTTP Basic Auth and the
 * X-Experience-API-Version header rather than the management API key.
 *
 * Base URL pattern: https://{host}/{lrs-slug}/xapi
 */

import type { Logger } from "./logger.js";
import { sanitizeUpstreamError, nullLogger } from "./logger.js";

const MAX_RETRIES = 2;
const BASE_BACKOFF_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

export interface StatementQueryParams {
  verb?: string;
  agent?: object;
  activity?: string;
  since?: string;
  until?: string;
  limit?: number;
  format?: "ids" | "exact" | "canonical";
}

export interface XAPIStatement {
  id?: string;
  actor?: {
    objectType?: string;
    name?: string;
    mbox?: string;
    mbox_sha1sum?: string;
    openid?: string;
    account?: { homePage?: string; name?: string };
  };
  verb?: {
    id?: string;
    display?: Record<string, string>;
  };
  object?: {
    id?: string;
    objectType?: string;
    definition?: {
      name?: Record<string, string>;
      description?: Record<string, string>;
      type?: string;
    };
  };
  result?: {
    score?: {
      scaled?: number;
      raw?: number;
      min?: number;
      max?: number;
    };
    success?: boolean;
    completion?: boolean;
    response?: string;
    duration?: string;
  };
  context?: Record<string, unknown>;
  timestamp?: string;
  stored?: string;
  authority?: Record<string, unknown>;
  version?: string;
  [key: string]: unknown;
}

export interface XAPIStatementPage {
  statements: XAPIStatement[];
  more?: string;
}

export class XAPIClient {
  readonly xapiUrl: string;
  private readonly authHeader: string;
  private readonly versionHeader = "1.0.3";
  private readonly timeoutMs: number;
  private readonly logger: Logger;

  constructor(
    xapiUrl: string,
    key: string,
    secret: string,
    timeoutMs = 30_000,
    logger: Logger = nullLogger
  ) {
    this.xapiUrl = xapiUrl.replace(/\/+$/, "");
    this.authHeader = `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
    this.timeoutMs = timeoutMs;
    this.logger = logger;
  }

  private get baseHeaders(): Record<string, string> {
    return {
      Authorization: this.authHeader,
      "X-Experience-API-Version": this.versionHeader,
      Accept: "application/json",
      "Content-Type": "application/json",
    };
  }

  private async fetchWithRetry(
    url: string,
    init: RequestInit,
    path: string
  ): Promise<Response> {
    const cid = this.logger.newCorrelationId();
    this.logger.debug("http.request", { cid, method: init.method ?? "GET", path });

    let attempt = 0;
    while (true) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      const start = Date.now();

      let response: Response;
      try {
        response = await fetch(url, { ...init, signal: controller.signal });
      } catch (err) {
        clearTimeout(timer);
        const ms = Date.now() - start;
        const isTimeout = err instanceof Error && err.name === "AbortError";
        this.logger.info("http.error", { cid, path, attempt, ms, timeout: isTimeout });
        if (isTimeout) {
          throw new Error(`xAPI request timed out after ${this.timeoutMs}ms (${path})`);
        }
        throw new Error(`xAPI network error: ${(err as Error).message}`);
      } finally {
        clearTimeout(timer);
      }

      const ms = Date.now() - start;

      if (isRetryable(response.status) && attempt < MAX_RETRIES) {
        let delay = BASE_BACKOFF_MS * Math.pow(2, attempt);
        if (response.status === 429) {
          const retryAfter = response.headers.get("Retry-After");
          if (retryAfter) {
            const parsed = parseInt(retryAfter, 10);
            if (Number.isFinite(parsed) && parsed > 0) delay = parsed * 1000;
          }
        }
        this.logger.info("http.retry", { cid, path, attempt: attempt + 1, status: response.status, delay_ms: delay });
        attempt++;
        await sleep(delay);
        continue;
      }

      this.logger.debug("http.response", { cid, path, status: response.status, ms });
      return response;
    }
  }

  async getStatements(params: StatementQueryParams): Promise<XAPIStatementPage> {
    const qs = new URLSearchParams();
    if (params.verb)     qs.set("verb", params.verb);
    if (params.agent)    qs.set("agent", JSON.stringify(params.agent));
    if (params.activity) qs.set("activity", params.activity);
    if (params.since)    qs.set("since", params.since);
    if (params.until)    qs.set("until", params.until);
    if (params.limit)    qs.set("limit", String(params.limit));
    if (params.format)   qs.set("format", params.format);

    const path = "/statements";
    const url = `${this.xapiUrl}${path}${qs.toString() ? `?${qs}` : ""}`;
    const res = await this.fetchWithRetry(url, { headers: this.baseHeaders }, path);

    if (!res.ok) {
      const rawBody = await res.text().catch(() => "");
      const safeBody = sanitizeUpstreamError(rawBody);
      throw new Error(`xAPI GET /statements failed: HTTP ${res.status}${safeBody ? ` — ${safeBody}` : ""}`);
    }

    const data = (await res.json()) as XAPIStatementPage;
    return {
      statements: Array.isArray(data.statements) ? data.statements : [],
      more: typeof data.more === "string" ? data.more : undefined,
    };
  }

  async aggregate(pipeline: object[]): Promise<unknown[]> {
    const path = "/statements/aggregate";
    const url = `${this.xapiUrl}${path}`;
    const res = await this.fetchWithRetry(
      url,
      { method: "POST", headers: this.baseHeaders, body: JSON.stringify(pipeline) },
      path
    );

    if (!res.ok) {
      const rawBody = await res.text().catch(() => "");
      const safeBody = sanitizeUpstreamError(rawBody);
      throw new Error(`xAPI POST /statements/aggregate failed: HTTP ${res.status}${safeBody ? ` — ${safeBody}` : ""}`);
    }

    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }

  /** Lightweight connectivity check — returns true if credentials are valid */
  async ping(): Promise<{ ok: boolean; status: number; error?: string }> {
    try {
      const qs = new URLSearchParams({ limit: "1" });
      const res = await this.fetchWithRetry(
        `${this.xapiUrl}/statements?${qs}`,
        { headers: this.baseHeaders },
        "/statements"
      );
      return { ok: res.ok, status: res.status };
    } catch (err) {
      return { ok: false, status: 0, error: (err as Error).message };
    }
  }
}
