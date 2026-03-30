import type { PaginationParams, ResolvedConfig } from "./types.js";

export class VeracityLRSClient {
  private baseUrl: string;
  private apiKey: string;
  public profileName?: string;

  constructor(config: ResolvedConfig) {
    // Normalize: strip trailing slash
    this.baseUrl = config.url.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.profileName = config.profileName;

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

  private buildUrl(path: string, params?: PaginationParams): string {
    const url = new URL(`${this.baseUrl}${path}`);
    if (params?.page !== undefined) {
      url.searchParams.set("page", String(params.page));
    }
    if (params?.limit !== undefined) {
      url.searchParams.set("limit", String(params.limit));
    }
    if (params?.search) {
      url.searchParams.set("search", JSON.stringify(params.search));
    }
    return url.toString();
  }

  private async request<T>(
    method: string,
    path: string,
    options?: { params?: PaginationParams; body?: unknown }
  ): Promise<T> {
    const url = this.buildUrl(path, options?.params);
    const init: RequestInit = {
      method,
      headers: this.headers(),
    };
    if (options?.body !== undefined) {
      init.body = JSON.stringify(options.body);
    }

    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown network error";
      throw new Error(
        `Failed to connect to Veracity LRS at ${this.baseUrl}: ${message}`
      );
    }

    if (!response.ok) {
      let errorBody = "";
      try {
        errorBody = await response.text();
      } catch {
        // ignore
      }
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
        throw new Error(
          "Rate limit exceeded. Wait before making more requests."
        );
      }
      throw new Error(
        `Veracity LRS API error (${response.status}): ${errorBody || response.statusText}`
      );
    }

    // Some DELETE endpoints may return no content
    const text = await response.text();
    if (!text) {
      return {} as T;
    }
    return JSON.parse(text) as T;
  }

  async list<T>(path: string, params?: PaginationParams): Promise<T> {
    return this.request<T>("GET", path, { params });
  }

  async get<T>(path: string, id: string): Promise<T> {
    return this.request<T>("GET", `${path}/${id}`);
  }

  async create<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>("POST", path, { body });
  }

  async update<T>(path: string, id: string, body: unknown): Promise<T> {
    return this.request<T>("PUT", `${path}/${id}`, { body });
  }

  async remove(path: string, id: string): Promise<void> {
    await this.request<unknown>("DELETE", `${path}/${id}`);
  }
}
