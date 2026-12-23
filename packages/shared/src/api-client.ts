import type { ApiErrorPayload, RefreshResponse, ValidationIssue } from "./types";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: ValidationIssue[];

  constructor(status: number, code: string, issues?: ValidationIssue[], message?: string) {
    super(message ?? code);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  skipAuth?: boolean;
  retryOnUnauthorized?: boolean;
}

export interface ApiClientConfig {
  baseUrl: string;
  onSessionExpired?: () => void;
}

export interface ApiClient {
  getAccessToken(): string | null;
  setAccessToken(token: string | null): void;
  refreshAccessToken(): Promise<string>;
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  get<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
  delete<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T>;
}

const AUTH_NO_RETRY_PATHS = new Set([
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
  "/auth/signup",
  "/auth/invitations/redeem",
]);

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

function buildUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${normalizeBaseUrl(baseUrl)}${cleanPath}`, window.location.origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const payload = (await res.json()) as Partial<ApiErrorPayload>;
      const code = payload.error ?? `HTTP_${res.status}`;
      return new ApiClientError(res.status, code, payload.issues);
    } catch {
      return new ApiClientError(res.status, `HTTP_${res.status}`);
    }
  }
  return new ApiClientError(res.status, `HTTP_${res.status}`);
}

export function createApiClient(config: ApiClientConfig): ApiClient {
  let accessToken: string | null = null;
  let refreshPromise: Promise<string> | null = null;

  const setAccessToken = (token: string | null) => {
    accessToken = token;
  };

  const getAccessToken = () => accessToken;

  const performRefresh = async (): Promise<string> => {
    const res = await fetch(buildUrl(config.baseUrl, "/auth/refresh"), {
      method: "POST",
      credentials: "include",
      headers: {
        "X-CSRF-Protection": "1",
      },
    });
    if (!res.ok) {
      throw await parseErrorResponse(res);
    }
    const data = (await res.json()) as RefreshResponse;
    accessToken = data.accessToken;
    return data.accessToken;
  };

  const refreshAccessToken = async (): Promise<string> => {
    if (!refreshPromise) {
      refreshPromise = performRefresh().finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  };

  const request = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
    const {
      body,
      query,
      skipAuth = false,
      retryOnUnauthorized = true,
      headers: customHeaders,
      method = "GET",
      ...rest
    } = options;

    const upperMethod = method.toUpperCase();
    const headers = new Headers(customHeaders);

    if (body !== undefined && !(body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    if (upperMethod !== "GET" && upperMethod !== "HEAD" && upperMethod !== "OPTIONS") {
      headers.set("X-CSRF-Protection", "1");
    }

    if (!skipAuth && accessToken && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }

    const executeFetch = (tokenOverride?: string | null) => {
      const reqHeaders = new Headers(headers);
      if (!skipAuth && tokenOverride) {
        reqHeaders.set("Authorization", `Bearer ${tokenOverride}`);
      }
      return fetch(buildUrl(config.baseUrl, path, query), {
        ...rest,
        method: upperMethod,
        credentials: "include",
        headers: reqHeaders,
        body:
          body === undefined
            ? undefined
            : body instanceof FormData
              ? body
              : JSON.stringify(body),
      });
    };

    let res = await executeFetch(accessToken);

    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const isEligibleForRetry =
      res.status === 401 &&
      retryOnUnauthorized &&
      !skipAuth &&
      !AUTH_NO_RETRY_PATHS.has(normalizedPath);

    if (isEligibleForRetry) {
      try {
        const nextToken = await refreshAccessToken();
        res = await executeFetch(nextToken);
      } catch (refreshError) {
        accessToken = null;
        config.onSessionExpired?.();
        throw refreshError;
      }
    }

    if (!res.ok) {
      throw await parseErrorResponse(res);
    }

    if (res.status === 204 || res.headers.get("content-length") === "0") {
      return undefined as T;
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as T;
    }

    return undefined as T;
  };

  return {
    getAccessToken,
    setAccessToken,
    refreshAccessToken,
    request,
    get: (path, options) => request(path, { ...options, method: "GET" }),
    post: (path, body, options) => request(path, { ...options, method: "POST", body }),
    patch: (path, body, options) => request(path, { ...options, method: "PATCH", body }),
    put: (path, body, options) => request(path, { ...options, method: "PUT", body }),
    delete: (path, options) => request(path, { ...options, method: "DELETE" }),
  };
}
