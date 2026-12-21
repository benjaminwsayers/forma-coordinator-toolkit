import { createApsHttpError, ToolkitError } from "./errors.js";
import { redactSecrets } from "./redact.js";
import type { SafetyGuard } from "./safety.js";

export type QueryValue = string | number | boolean | undefined;

export interface HttpClientOptions {
  getAccessToken: () => Promise<string>;
  safety: SafetyGuard;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
  region?: string;
  baseUrl?: string;
}

export interface RequestOptions {
  method?: string;
  path: string;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface JsonApiPage<T> {
  data?: T[];
  links?: {
    next?: { href?: string } | string;
  };
}

export interface OffsetPage<T> {
  results?: T[];
  pagination?: {
    limit?: number;
    offset?: number;
    totalResults?: number;
    nextUrl?: string;
  };
}

const DEFAULT_BASE_URL = "https://developer.api.autodesk.com";

export class ApsHttpClient {
  private readonly getAccessToken: () => Promise<string>;
  private readonly safety: SafetyGuard;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly region: string | undefined;
  private readonly baseUrl: string;

  constructor(options: HttpClientOptions) {
    this.getAccessToken = options.getAccessToken;
    this.safety = options.safety;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.maxRetries = options.maxRetries ?? 5;
    this.sleep = options.sleep ?? defaultSleep;
    this.region = options.region;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
  }

  async get<T>(
    path: string,
    query?: Record<string, QueryValue>,
    headers?: Record<string, string>,
  ): Promise<T> {
    return this.request<T>({ method: "GET", path, query, headers });
  }

  async request<T>(options: RequestOptions): Promise<T> {
    const method = (options.method ?? "GET").toUpperCase();
    this.safety.assertRequestAllowed(method, options.path);

    const url = this.buildUrl(options.path, options.query);
    let attempt = 0;

    while (true) {
      const token = await this.getAccessToken();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      };

      if (this.region) {
        headers.Region = this.region;
        headers["x-ads-region"] = this.region;
      }

      if (options.headers) {
        Object.assign(headers, options.headers);
      }

      let body: string | undefined;
      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(options.body);
      }

      const response = await this.fetchImpl(url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (response.status === 429 && attempt < this.maxRetries) {
        const waitMs = retryAfterMs(response.headers.get("retry-after"), attempt);
        attempt += 1;
        await this.sleep(waitMs);
        continue;
      }

      if (!response.ok) {
        const detail = await safeErrorText(response);
        throw createApsHttpError(
          response.status,
          options.path,
          `APS request failed (${response.status}) for ${method} ${options.path}${detail ? `: ${detail}` : ""}`,
        );
      }

      if (response.status === 204) {
        return undefined as T;
      }

      return (await response.json()) as T;
    }
  }

  async getJsonApiPages<T>(
    path: string,
    query?: Record<string, QueryValue>,
    headers?: Record<string, string>,
  ): Promise<T[]> {
    const items: T[] = [];
    let nextPath: string | undefined = path;
    let nextQuery = query;
    let guard = 0;

    while (nextPath) {
      guard += 1;
      if (guard > 500) {
        throw new ToolkitError("PAGINATION_LIMIT", "Stopped after 500 pages.");
      }

      const page: JsonApiPage<T> = await this.get<JsonApiPage<T>>(
        nextPath,
        nextQuery,
        headers,
      );
      if (page.data) {
        items.push(...page.data);
      }

      const nextHref = readNextHref(page.links?.next);
      if (!nextHref) {
        break;
      }
      nextPath = nextHref;
      nextQuery = undefined;
    }

    return items;
  }

  async getOffsetPages<T>(
    path: string,
    query: Record<string, QueryValue> = {},
    pageSize = 50,
    headers?: Record<string, string>,
  ): Promise<T[]> {
    const items: T[] = [];
    let offset = Number(query.offset ?? 0);
    const limit = Number(query.limit ?? pageSize);
    let guard = 0;

    while (true) {
      guard += 1;
      if (guard > 500) {
        throw new ToolkitError("PAGINATION_LIMIT", "Stopped after 500 pages.");
      }

      const page = await this.get<OffsetPage<T>>(
        path,
        {
          ...query,
          limit,
          offset,
        },
        headers,
      );
      const results = page.results ?? [];
      items.push(...results);

      const total = page.pagination?.totalResults;
      const nextUrl = page.pagination?.nextUrl;
      if (results.length === 0) {
        break;
      }
      if (typeof total === "number" && items.length >= total) {
        break;
      }
      if (!nextUrl && results.length < limit) {
        break;
      }

      offset += results.length;
    }

    return items;
  }

  private buildUrl(path: string, query?: Record<string, QueryValue>): string {
    const url = path.startsWith("http://") || path.startsWith("https://")
      ? new URL(path)
      : new URL(path.startsWith("/") ? path : `/${path}`, this.baseUrl);

    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    return url.toString();
  }
}

export function retryAfterMs(header: string | null, attempt: number): number {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.max(250, seconds * 1000);
    }
    const dateMs = Date.parse(header);
    if (Number.isFinite(dateMs)) {
      return Math.max(250, dateMs - Date.now());
    }
  }
  return Math.min(30_000, 500 * 2 ** attempt);
}

function readNextHref(
  next: { href?: string } | string | undefined,
): string | undefined {
  if (!next) {
    return undefined;
  }
  if (typeof next === "string") {
    return next;
  }
  return next.href;
}

async function safeErrorText(response: Response): Promise<string> {
  try {
    const text = await response.text();
    return redactSecrets(text.slice(0, 300).replace(/\s+/g, " ").trim());
  } catch {
    return "";
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
