/**
 * Veracity xAPI HTTP Client
 *
 * Separate from VeracityLRSClient — uses HTTP Basic Auth and the
 * X-Experience-API-Version header rather than the management API key.
 *
 * Base URL pattern: https://{host}/{lrs-slug}/xapi
 */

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

  constructor(xapiUrl: string, key: string, secret: string) {
    this.xapiUrl = xapiUrl.replace(/\/+$/, "");
    this.authHeader = `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
  }

  private get baseHeaders(): Record<string, string> {
    return {
      Authorization: this.authHeader,
      "X-Experience-API-Version": this.versionHeader,
      Accept: "application/json",
      "Content-Type": "application/json",
    };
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

    const url = `${this.xapiUrl}/statements${qs.toString() ? `?${qs}` : ""}`;
    const res = await fetch(url, { headers: this.baseHeaders });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`xAPI GET /statements failed: HTTP ${res.status}${body ? ` — ${body.slice(0, 200)}` : ""}`);
    }

    const data = (await res.json()) as XAPIStatementPage;
    return {
      statements: Array.isArray(data.statements) ? data.statements : [],
      more: typeof data.more === "string" ? data.more : undefined,
    };
  }

  async aggregate(pipeline: object[]): Promise<unknown[]> {
    const url = `${this.xapiUrl}/statements/aggregate`;
    const res = await fetch(url, {
      method: "POST",
      headers: this.baseHeaders,
      body: JSON.stringify(pipeline),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`xAPI POST /statements/aggregate failed: HTTP ${res.status}${body ? ` — ${body.slice(0, 200)}` : ""}`);
    }

    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }

  /** Lightweight connectivity check — returns true if credentials are valid */
  async ping(): Promise<{ ok: boolean; status: number; error?: string }> {
    try {
      const qs = new URLSearchParams({ limit: "1" });
      const res = await fetch(`${this.xapiUrl}/statements?${qs}`, {
        headers: this.baseHeaders,
      });
      return { ok: res.ok, status: res.status };
    } catch (err) {
      return { ok: false, status: 0, error: (err as Error).message };
    }
  }
}
