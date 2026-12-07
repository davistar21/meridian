/**
 * A very small IndexedDB wrapper for the observer app: one key-value store
 * and one outbox store. The database name is as plain as the app's.
 */
const DB_NAME = "notes";
const DB_VERSION = 1;
export const KV = "kv";
export const OUTBOX = "outbox";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opening = null;
      reject(req.error ?? new Error("IndexedDB unavailable"));
    };
  }));
}

function run<T>(
  store: string,
  mode: IDBTransactionMode,
  op: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = op(tx.objectStore(store));
        tx.oncomplete = () => resolve(req.result as T);
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
      }),
  );
}

export const idb = {
  get: <T>(store: string, key: IDBValidKey) =>
    run<T | undefined>(store, "readonly", (s) => s.get(key)),
  put: (store: string, value: unknown, key?: IDBValidKey) =>
    run<IDBValidKey>(store, "readwrite", (s) => s.put(value, key)),
  delete: (store: string, key: IDBValidKey) =>
    run<undefined>(store, "readwrite", (s) => s.delete(key)),
  all: <T>(store: string) => run<T[]>(store, "readonly", (s) => s.getAll()),
  clear: (store: string) => run<undefined>(store, "readwrite", (s) => s.clear()),
};

/** For tests: forget the open connection (fake-indexeddb is reset between tests). */
export function resetIdbForTests() {
  opening = null;
}
