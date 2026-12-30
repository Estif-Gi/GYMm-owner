const STORAGE_PREFIX = "gym_cache:v1:";
const MAX_PERSISTED_ENTRIES = 20;
const MAX_ENTRY_CHARS = 50_000;

export type CacheStatus = "idle" | "loading" | "ready" | "stale";

interface CacheEntry<T = unknown> {
  data: T;
  fetchedAt: number;
  expiresAt: number;
  lastUsed: number;
}

const memory = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
const listeners = new Map<string, Set<() => void>>();

const PERSISTABLE_SUFFIXES = ["/plans", "/payment-destinations", "/sections"];

export function isPersistablePath(path: string): boolean {
  const clean = path.split("?")[0] ?? path;
  return PERSISTABLE_SUFFIXES.some((s) => clean.endsWith(s));
}

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

function evictOldestStorage(count = 1): void {
  try {
    const entries: { k: string; lastUsed: number }[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
      let lastUsed = 0;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(k) ?? "{}") as {
          lastUsed?: number;
        };
        lastUsed = Number(parsed.lastUsed ?? 0);
      } catch {
        lastUsed = 0;
      }
      entries.push({ k, lastUsed });
    }
    entries.sort((a, b) => a.lastUsed - b.lastUsed);
    for (const item of entries.slice(0, count)) {
      window.localStorage.removeItem(item.k);
    }
  } catch {
    // Ignore storage access errors
  }
}

function readStorage<T>(key: string): CacheEntry<T> | null {
  try {
    const raw = window.localStorage.getItem(storageKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (
      !parsed ||
      typeof parsed.expiresAt !== "number" ||
      Date.now() > parsed.expiresAt
    ) {
      window.localStorage.removeItem(storageKey(key));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStorage<T>(key: string, entry: CacheEntry<T>): void {
  try {
    const serialized = JSON.stringify(entry);
    if (serialized.length > MAX_ENTRY_CHARS) return;

    let cacheKeys = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      if (window.localStorage.key(i)?.startsWith(STORAGE_PREFIX)) {
        cacheKeys++;
      }
    }
    if (
      cacheKeys >= MAX_PERSISTED_ENTRIES &&
      !window.localStorage.getItem(storageKey(key))
    ) {
      evictOldestStorage(cacheKeys - MAX_PERSISTED_ENTRIES + 1);
    }

    try {
      window.localStorage.setItem(storageKey(key), serialized);
    } catch {
      // Handle QuotaExceededError by evicting oldest cache entries once
      evictOldestStorage(5);
      try {
        window.localStorage.setItem(storageKey(key), serialized);
      } catch {
        // Fall back to memory-only cache
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

export function getCached<T>(
  key: string,
  persist = false,
): { entry: CacheEntry<T>; status: CacheStatus } | null {
  const now = Date.now();
  let entry = memory.get(key) as CacheEntry<T> | undefined;
  if (!entry && persist) {
    const fromDisk = readStorage<T>(key);
    if (fromDisk) {
      entry = fromDisk;
      memory.set(key, entry);
    }
  }
  if (!entry) return null;
  entry.lastUsed = now;
  return {
    entry,
    status: now > entry.expiresAt ? "stale" : "ready",
  };
}

export function setCached<T>(
  key: string,
  data: T,
  ttlMs: number,
  persist = false,
): CacheEntry<T> {
  const now = Date.now();
  const entry: CacheEntry<T> = {
    data,
    fetchedAt: now,
    expiresAt: now + ttlMs,
    lastUsed: now,
  };
  memory.set(key, entry);
  if (persist) {
    writeStorage(key, entry);
  }
  return entry;
}

export async function dedupeFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs: number,
  persist = false,
): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher()
    .then((data) => {
      setCached(key, data, ttlMs, persist);
      return data;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}

export function subscribeCache(key: string, listener: () => void): () => void {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set?.size === 0) listeners.delete(key);
  };
}

export function invalidateCache(matchPrefix: string): void {
  const keysToNotify = new Set<string>();
  for (const key of memory.keys()) {
    if (key.includes(matchPrefix)) {
      memory.delete(key);
      keysToNotify.add(key);
    }
  }
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX) && k.includes(matchPrefix)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
  for (const key of listeners.keys()) {
    if (key.includes(matchPrefix)) {
      keysToNotify.add(key);
    }
  }
  for (const key of keysToNotify) {
    listeners.get(key)?.forEach((fn) => fn());
  }
}

export function clearAllCache(): void {
  memory.clear();
  inFlight.clear();
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}
