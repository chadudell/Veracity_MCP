import type { PaginationParams, ResolvedConfig } from "./types.js";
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

/** Safe filter params constructed server-side — never passed from model directly */
export interface FilterParams {
  filter?: Record<string, unknown>;
}

export class VeracityLRSClient {
  private baseUrl: string;
  private apiKey: string;
  private timeoutMs: number;
  private logger: Logger;
  public profileName?: string;

  constructor(config: ResolvedConfig, logger: Logger = nullLogger) {
    this.baseUrl = config.url.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.timeoutMs = config.requestTimeoutMs;
    this.profileName = config.profileName;
    this.logger = logger;

    if (this.baseUrl.startsWith("http://")) {
      console.error(
        "[veracity-lrs] WARNING: Using HTTP (not HTTPS). Your API key will be sent in plaintext."
      );
    }
  }

  get url(): string {
    return this.baseUrl;
  }

  private headers(): Record<string, string> {
    return {
      "x-veracity-api-key": this.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
  }

  private buildUrl(path: string, params?: PaginationParams & FilterParams): string {
    const url = new URL(`${this.baseUrl}${path}`);
    if (params?.page !== undefined) {
      url.searchParams.set("page", String(params.page));
    }
    if (params?.limit !== undefined) {
      url.searchParams.set("limit", String(params.limit));
    }
    // filter is assembled server-side from typed inputs — never from raw model input
    if (params?.filter && Object.keys(params.filter).length > 0) {
      url.searchParams.set("search", JSON.stringify(params.filter));
    }
    return url.toString();
  }

  private async request<T>(
    method: string,
    path: string,
    options?: { params?: PaginationParams & FilterParams; body?: unknown },
    correlationId?: string
  ): Promise<T> {
    const cid = correlationId ?? this.logger.newCorrelationId();
    const url = this.buildUrl(path, options?.params);
    // Log path only — never the full URL with search params (may contain encoded filters)
    this.logger.debug("http.request", { cid, method, path });

    const init: RequestInit = {
      method,
      headers: this.headers(),
    };
    if (options?.body !== undefined) {
      init.body = JSON.stringify(options.body);
    }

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
          throw new Error(
            `Request to Veracity LRS timed out after ${this.timeoutMs}ms (${path})`
          );
        }
        const message = err instanceof Error ? err.message : "Unknown network error";
        throw new Error(`Failed to connect to Veracity LRS at ${this.baseUrl}: ${message}`);
      } finally {
        clearTimeout(timer);
      }

      const ms = Date.now() - start;

      // Handle retryable statuses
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

      if (!response.ok) {
        let rawBody = "";
        try {
          rawBody = await response.text();
        } catch {
          // ignore
        }
        const safeBody = sanitizeUpstreamError(rawBody);

        if (response.status === 401) {
          throw new Error(
            "Authentication failed. Check that your API key is valid and has the correct permissions."
          );
        }
        if (response.status === 403) {
          throw new Error(
            "Access denied. Your API key does not have permission for this operation."
          );
        }
        if (response.status === 404) {
          throw new Error(`Resource not found: ${path}`);
        }
        if (response.status === 429) {
          throw new Error("Rate limit exceeded. Wait before making more requests.");
        }
        throw new Error(
          `Veracity LRS API error (${response.status})${safeBody ? `: ${safeBody}` : ""}`
        );
      }

      // Some DELETE endpoints return no content
      const text = await response.text();
      if (!text) {
        return {} as T;
      }
      return JSON.parse(text) as T;
    }
  }

  async list<T>(path: string, params?: PaginationParams & FilterParams): Promise<T> {
    const cid = this.logger.newCorrelationId();
    this.logger.info("client.list", { cid, path });
    return this.request<T>("GET", path, { params }, cid);
  }

  async get<T>(path: string, id: string): Promise<T> {
    const cid = this.logger.newCorrelationId();
    this.logger.info("client.get", { cid, path });
    return this.request<T>("GET", `${path}/${id}`, undefined, cid);
  }

  async create<T>(path: string, body: unknown): Promise<T> {
    const cid = this.logger.newCorrelationId();
    this.logger.info("client.create", { cid, path });
    return this.request<T>("POST", path, { body }, cid);
  }

  async update<T>(path: string, id: string, body: unknown): Promise<T> {
    const cid = this.logger.newCorrelationId();
    this.logger.info("client.update", { cid, path });
    return this.request<T>("PUT", `${path}/${id}`, { body }, cid);
  }

  async remove(path: string, id: string): Promise<void> {
    const cid = this.logger.newCorrelationId();
    this.logger.info("client.remove", { cid, path });
    await this.request<unknown>("DELETE", `${path}/${id}`, undefined, cid);
  }
}
