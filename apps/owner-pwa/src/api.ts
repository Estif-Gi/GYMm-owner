import {
  createApiClient,
  createAuthStore,
  ApiClientError,
  type CursorPage,
} from "@gym/shared";
import { useEffect, useState } from "react";
import {
  clearAllCache,
  dedupeFetch,
  getCached,
  invalidateCache,
  isPersistablePath,
  subscribeCache,
} from "./cache";
import { validateImage, type Row } from "./domain";
export const base = import.meta.env.VITE_API_BASE_URL || "/api/v1";
export const api = createApiClient({
  baseUrl: base,
  onSessionExpired: () => {
    clearAllCache();
    auth.getState().clearSession();
  },
});
export const auth = createAuthStore({ apiClient: api });
export function errorText(e: unknown) {
  if (!navigator.onLine) return "You are offline. Reconnect and try again.";
  if (e instanceof ApiClientError) {
    const messages:Record<string,string> = {
      OWNER_PERMISSION_DENIED: "The administrator has disabled this area for gym owners.",
      ALREADY_CHECKED_IN_TODAY: "Already checked in today. Please return on the next gym day.",
      INVALID_TOKEN: "This QR or access token is invalid or expired. Ask for a fresh QR and try again.",
      QR_SCOPE_INVALID: "This QR belongs to a different gym or person type. Switch to the correct gym or request a new QR.",
      MEMBERSHIP_INACTIVE: "This member has no active membership. Record a renewal before checking in.",
      SUBJECT_NOT_FOUND: "This person does not have active access to the selected gym.",
      GYM_ACCESS_DENIED: "Your access to this gym is no longer active. Contact the platform administrator.",
    };
    if(messages[e.code]) return messages[e.code];
    return `${e.code.replaceAll("_", " ")}${e.issues?.map((i) => ` · ${i.path.join(".")}: ${i.message}`).join("") ?? ""}`;
  }
  return e instanceof Error ? e.message : "Something went wrong. Please retry.";
}
export async function allRows(path: string, signal?: AbortSignal) {
  const items: Row[] = [];
  let after: string | null = null;
  do {
    const page: CursorPage<Row> = await api.get(path, {
      query: { limit: 100, after },
      signal,
      cache: "no-store",
    });
    items.push(...page.items);
    after = page.nextCursor;
  } while (after);
  return items;
}
export function useRows(path: string, ttlMs = 60_000) {
  const userId = auth.getState().user?.id ?? "anon";
  const cacheKey = `${userId}:${path}`;
  const persist = isPersistablePath(path);
  const initial = getCached<Row[]>(cacheKey, persist);
  const [rows, setRows] = useState<Row[]>(initial?.entry.data ?? []),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(!initial),
    [version, setVersion] = useState(0);

  useEffect(() => {
    return subscribeCache(cacheKey, () => setVersion((v) => v + 1));
  }, [cacheKey]);

  useEffect(() => {
    const c = new AbortController();
    const cached = getCached<Row[]>(cacheKey, persist);
    if (cached) {
      setRows(cached.entry.data);
      setLoading(false);
      if (cached.status === "ready") {
        setError("");
        return () => c.abort();
      }
    } else {
      setRows([]);
      setLoading(true);
    }
    setError("");
    dedupeFetch(
      cacheKey,
      () => allRows(path, c.signal),
      ttlMs,
      persist,
    )
      .then((r) => {
        if (!c.signal.aborted) setRows(r);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [cacheKey, path, persist, ttlMs, version]);

  return {
    rows,
    error,
    loading,
    reload: () => {
      invalidateCache(cacheKey);
      setVersion((v) => v + 1);
    },
  };
}
export async function binary(path: string, options: RequestInit = {}) {
  if (!navigator.onLine) throw Error("Reconnect to access images.");
  const run = () =>
    fetch(`${base}${path}`, {
      ...options,
      credentials: "include",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${api.getAccessToken()}`,
        "X-CSRF-Protection": "1",
        ...options.headers,
      },
    });
  let r = await run();
  if (r.status === 401) {
    await api.refreshAccessToken();
    r = await run();
  }
  if (!r.ok) {
    const b = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    throw Error(b.error);
  }
  return r;
}
export async function upload(
  gymId: string,
  file: File,
  category: "PROOF" | "CATALOG" | "WORKOUT",
) {
  validateImage(file);
  return (
    await binary(`/gyms/${gymId}/media?category=${category}`, {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    })
  ).json() as Promise<Row>;
}
