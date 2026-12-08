/** Minimal typed client for the parts of the Phoenix REST API scrubline uses (tested against Phoenix 22.1). */

export type Query = Record<string, string | number | boolean | string[] | undefined | null>;

export class PhoenixError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly path: string,
  ) {
    super(`Phoenix ${status} on ${path}: ${message}`);
    this.name = "PhoenixError";
  }
}

export interface PhoenixClientOptions {
  baseUrl: string;
  apiKey?: string | undefined;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class PhoenixClient {
  private readonly baseUrl: string;
  private readonly apiKey: string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: PhoenixClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  async request<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, options: { query?: Query; body?: unknown } = {}): Promise<T> {
    const text = await this.send(method, path, options);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Phoenix's own version, e.g. "22.1.0". */
  async version(): Promise<string> {
    return (await this.send("GET", "/arize_phoenix_version")).trim();
  }

  private async send(method: "GET" | "POST" | "PUT" | "DELETE", path: string, options: { query?: Query; body?: unknown } = {}): Promise<string> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, v));
      else url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    if (options.body !== undefined) headers["content-type"] = "application/json";

    const response = await this.fetchImpl(url, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await response.text();
    if (!response.ok) throw new PhoenixError(response.status, text.slice(0, 500) || response.statusText, path);
    return text;
  }

  get<T>(path: string, query?: Query): Promise<T> {
    return this.request<T>("GET", path, query ? { query } : {});
  }

  post<T>(path: string, body: unknown, query?: Query): Promise<T> {
    return this.request<T>("POST", path, { body, ...(query ? { query } : {}) });
  }

  /** Follows `next_cursor` until exhausted or `max` items were collected. */
  async paginate<T>(path: string, query: Query, max = 10_000): Promise<T[]> {
    const items: T[] = [];
    let cursor: string | null | undefined;
    do {
      const page = await this.get<{ data: T[]; next_cursor: string | null }>(path, { ...query, cursor });
      items.push(...page.data);
      cursor = page.next_cursor;
    } while (cursor && items.length < max);
    return items.slice(0, max);
  }
}

// --- Response shapes (subset of Phoenix's OpenAPI schema) ---

export interface PhoenixSpan {
  id: string;
  name: string;
  context: { trace_id: string; span_id: string };
  span_kind: string;
  parent_id: string | null;
  start_time: string;
  end_time: string;
  status_code: string;
  status_message?: string;
  attributes?: Record<string, unknown>;
}

export interface PhoenixAnnotation {
  id: string;
  created_at: string;
  updated_at: string;
  source: string;
  user_id: string | null;
  name: string;
  annotator_kind: string;
  result: { label?: string | null; score?: number | null; explanation?: string | null } | null;
  metadata: Record<string, unknown> | null;
  identifier: string;
  span_id?: string;
  trace_id?: string;
}

export interface PhoenixProject {
  id: string;
  name: string;
  description: string | null;
}

export interface PhoenixAnnotationConfig {
  id: string;
  name: string;
  type: string;
}
