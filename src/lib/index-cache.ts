import { type Series, type SeriesKey, upsertDates } from "@/lib/index-valuation";
import { indexUpdateDay } from "@/lib/time";

export const seriesKeys = ["000300", "000510", "pb"] as const;
export type Snapshot<K extends SeriesKey> = { rows: Series[K]; at: number; day: string };
export type IndexCache = { [K in SeriesKey]?: Snapshot<K> };

// 公共历史序列不占用持仓 localStorage 配额，也不随用户备份上传。
function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("real-fund-mobile:index-history", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("history");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeRequest<T>(action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("history", "readwrite");
      const request = action(tx.objectStore("history"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function readIndexCache(): Promise<IndexCache> {
  const entries = await Promise.all(seriesKeys.map(async (key) => [key, await storeRequest((store) => store.get(key))]));
  return Object.fromEntries(entries);
}

export function needsUpdate(snapshot?: Snapshot<SeriesKey>) {
  return !snapshot || Date.now() - snapshot.at >= 12 * 3600_000 || snapshot.day !== indexUpdateDay();
}

const pending = new Map<SeriesKey, Promise<{ snapshot: Snapshot<SeriesKey>; saved: boolean }>>();

export function updateIndex(key: SeriesKey, cache: IndexCache, manual: boolean) {
  const existing = pending.get(key);
  if (existing) return existing;
  const task = (async () => {
    const params = new URLSearchParams({ code: key });
    const previous = cache[key]?.rows ?? [];
    const since = previous.at(-1)?.date;
    if (key !== "pb" && since) params.set("since", since);
    if (manual) params.set("manual", "1");
    const response = await fetch(`/api/market-monitor?${params}`, { cache: "no-store", signal: AbortSignal.timeout(35000) });
    if (!response.ok) throw new Error("指数更新失败");
    const data = await response.json();
    if (!Array.isArray(data) || !data.length || (since && data.at(-1).date < since)) throw new Error("指数数据不完整");
    const rows = key === "pb" ? upsertDates(cache.pb?.rows ?? [], data as Series["pb"])
      : upsertDates(cache[key]?.rows ?? [], data as Series["000300"]);
    const snapshot = { rows, at: Date.now(), day: indexUpdateDay() };
    const saved = await storeRequest((store) => store.put(snapshot, key)).then(() => true, () => false);
    return { snapshot, saved };
  })().finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
