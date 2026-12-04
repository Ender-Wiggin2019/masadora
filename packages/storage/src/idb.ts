import type { SnapshotStore } from "./types.js";

const SNAPSHOT_STORE = "snapshots";
const DB_VERSION = 1;
const memorySnapshots = new Map<string, unknown>();
const scopeQueues = new Map<string, Promise<unknown>>();
const dbPromises = new Map<string, Promise<IDBDatabase | null>>();

function clone<T>(value: T): T {
  if (value === undefined || value === null) return value;
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function openDatabase(dbName: string): Promise<IDBDatabase | null> {
  if (typeof globalThis.indexedDB === "undefined") return Promise.resolve(null);
  const existing = dbPromises.get(dbName);
  if (existing) return existing;
  const promise = new Promise<IDBDatabase | null>((resolve, reject) => {
    const request = globalThis.indexedDB.open(dbName, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(SNAPSHOT_STORE)) {
        request.result.createObjectStore(SNAPSHOT_STORE, { keyPath: "scope" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  }).catch(() => null);
  dbPromises.set(dbName, promise);
  return promise;
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

export function createMemorySnapshotStore<T>(
  initial: T | null = null,
  scope = "memory",
): SnapshotStore<T> {
  let value = clone(initial);
  const listeners = new Set<(snapshot: T | null) => void>();
  return {
    scope,
    async get() {
      return clone(value);
    },
    async put(next) {
      value = clone(next);
      listeners.forEach((fn) => fn(clone(value)));
    },
    async clear() {
      value = null;
      listeners.forEach((fn) => fn(null));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function createIndexedDBSnapshotStore<T extends Record<string, unknown>>(
  dbName: string,
  scope: string,
): SnapshotStore<T> {
  const key = `${dbName}:${scope}`;
  const listeners = new Set<(snapshot: T | null) => void>();
  let channel: BroadcastChannel | null = null;

  if (
    typeof globalThis.window !== "undefined" &&
    typeof globalThis.BroadcastChannel === "function"
  ) {
    try {
      channel = new globalThis.BroadcastChannel(`masadora:${key}`);
      channel.onmessage = () => {
        void get().then((snap) => listeners.forEach((fn) => fn(snap)));
      };
    } catch {
      channel = null;
    }
  }

  async function get(): Promise<T | null> {
    const db = await openDatabase(dbName);
    if (!db) return clone((memorySnapshots.get(key) as T | undefined) ?? null);
    try {
      const tx = db.transaction(SNAPSHOT_STORE, "readonly");
      const result = await idbRequest(tx.objectStore(SNAPSHOT_STORE).get(scope));
      return clone((result as T | undefined) ?? null);
    } catch {
      return clone((memorySnapshots.get(key) as T | undefined) ?? null);
    }
  }

  async function put(snapshot: T): Promise<void> {
    const value = { ...clone(snapshot), scope };
    memorySnapshots.set(key, value);
    const db = await openDatabase(dbName);
    if (db) {
      try {
        const tx = db.transaction(SNAPSHOT_STORE, "readwrite");
        tx.objectStore(SNAPSHOT_STORE).put(value);
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
          tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
        });
      } catch {
        // Memory fallback stays active in private browsing or blocked IDB environments.
      }
    }
    try {
      channel?.postMessage({ updatedAt: Date.now() });
    } catch {
      /* closed channel */
    }
    listeners.forEach((fn) => fn(clone(value)));
  }

  async function clear(): Promise<void> {
    memorySnapshots.delete(key);
    const db = await openDatabase(dbName);
    if (db) {
      try {
        const tx = db.transaction(SNAPSHOT_STORE, "readwrite");
        tx.objectStore(SNAPSHOT_STORE).delete(scope);
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
          tx.onabort = () => reject(tx.error ?? new Error("IndexedDB delete aborted"));
        });
      } catch {
        /* best effort */
      }
    }
    try {
      channel?.postMessage({ cleared: true });
    } catch {
      /* closed channel */
    }
    listeners.forEach((fn) => fn(null));
  }

  return {
    scope,
    get,
    put,
    clear,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export async function withScopeLock<T>(scope: string, operation: () => Promise<T>): Promise<T> {
  const key = `masadora:${scope}`;
  const locks = (
    globalThis as unknown as {
      navigator?: {
        locks?: {
          request?: (name: string, opts: { mode: string }, fn: () => Promise<T>) => Promise<T>;
        };
      };
    }
  ).navigator?.locks;

  if (locks?.request) {
    return locks.request(key, { mode: "exclusive" }, operation);
  }

  const previous = scopeQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  scopeQueues.set(key, current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (scopeQueues.get(key) === current) scopeQueues.delete(key);
  }
}

export function getStorageCapability(): {
  readonly indexedDB: boolean;
  readonly broadcastChannel: boolean;
  readonly webLocks: boolean;
} {
  return {
    indexedDB: typeof globalThis.indexedDB !== "undefined",
    broadcastChannel: typeof globalThis.BroadcastChannel === "function",
    webLocks: Boolean(
      (globalThis as unknown as { navigator?: { locks?: { request?: unknown } } }).navigator?.locks
        ?.request,
    ),
  };
}
