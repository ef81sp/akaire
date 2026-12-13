import type { BucketStore } from "./dict/eijiro";

/** IndexedDB の小さなキー・値ストア。取得した内容の控えと、取り込んだ辞書を置く */
const DB_NAME = "akaire";
const STORE = "kv";
const EIJIRO = "eijiro";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      for (const name of [STORE, EIJIRO]) {
        if (!request.result.objectStoreNames.contains(name)) {
          request.result.createObjectStore(name);
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB"));
  });
  return opening;
}

function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
  name = STORE,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const request = action(db.transaction(name, mode).objectStore(name));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("IndexedDB"));
      }),
  );
}

/** 保存領域が使えない環境では undefined を返し、呼び出し側は取り直す */
export function kvGet(key: string): Promise<string | undefined> {
  return run<string | undefined>("readonly", (s) => s.get(key)).catch(
    () => undefined,
  );
}

export function kvSet(key: string, value: string): Promise<void> {
  return run("readwrite", (s) => s.put(value, key)).then(
    () => undefined,
    () => undefined,
  );
}

export function kvDelete(key: string): Promise<void> {
  return run("readwrite", (s) => s.delete(key)).then(
    () => undefined,
    () => undefined,
  );
}

/** 英辞郎の桶を置く保存領域。失敗は呼び出し側に伝える（取り込みの成否を示すため） */
export const eijiroStore: BucketStore = {
  async putMany(records) {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EIJIRO, "readwrite");
      const store = tx.objectStore(EIJIRO);
      for (const [key, value] of records) {
        store.put(value, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB"));
    });
  },
  valuesWithPrefix(prefix) {
    return run<string[]>(
      "readonly",
      (s) => s.getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`)),
      EIJIRO,
    );
  },
  async clear() {
    await run("readwrite", (s) => s.clear(), EIJIRO);
  },
};
