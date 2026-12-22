// IndexedDB store for uploaded files (key = media id). Used by media.upload in a later prompt.
const DB_NAME = "uh_blobs_v1";
const STORE = "files";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const blobs = {
  put: (id: string, blob: Blob) => tx("readwrite", (s) => s.put(blob, id)).then(() => undefined),
  get: (id: string) => tx<Blob | undefined>("readonly", (s) => s.get(id)),
  remove: (id: string) => tx("readwrite", (s) => s.delete(id)).then(() => undefined),
  clear: () => tx("readwrite", (s) => s.clear()).then(() => undefined),
  async url(id: string) {
    const b = await blobs.get(id);
    return b ? URL.createObjectURL(b) : null;
  },
};
