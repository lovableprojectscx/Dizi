export const RECENT_UPLOAD_WINDOW_MS = 10 * 60 * 1000; // 10 minutos

export interface RecentUploadEntry {
  key: string;
  fileName: string;
  uploadedAt: number;
}

export interface FileLike {
  name: string;
  size: number;
  lastModified: number;
}

export function getBulkFileSignature(file: FileLike): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export function pruneRecentUploads(
  entries: RecentUploadEntry[],
  now: number = Date.now(),
): RecentUploadEntry[] {
  return entries.filter((e) => now - e.uploadedAt <= RECENT_UPLOAD_WINDOW_MS);
}

export function findRecentDuplicateFiles<T extends FileLike>(
  files: T[],
  entries: RecentUploadEntry[],
  now: number = Date.now(),
): T[] {
  const active = pruneRecentUploads(entries, now);
  if (active.length === 0) return [];
  const activeKeys = new Set(active.map((e) => e.key));
  return files.filter((f) => activeKeys.has(getBulkFileSignature(f)));
}

function getStorageKey(storeId: string): string {
  return `dizi_bulk_recent_uploads_${storeId}`;
}

export function loadRecentBulkUploads(
  storeId: string,
  now: number = Date.now(),
): RecentUploadEntry[] {
  if (typeof window === "undefined" || !storeId) return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(storeId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const pruned = pruneRecentUploads(parsed, now);
    if (pruned.length !== parsed.length) {
      window.localStorage.setItem(getStorageKey(storeId), JSON.stringify(pruned));
    }
    return pruned;
  } catch {
    return [];
  }
}

export function saveRecentBulkUploads(
  storeId: string,
  files: FileLike[],
  now: number = Date.now(),
): void {
  if (typeof window === "undefined" || !storeId || files.length === 0) return;
  try {
    const existing = loadRecentBulkUploads(storeId, now);
    const byKey = new Map<string, RecentUploadEntry>();
    for (const e of existing) byKey.set(e.key, e);
    for (const f of files) {
      const key = getBulkFileSignature(f);
      byKey.set(key, { key, fileName: f.name, uploadedAt: now });
    }
    window.localStorage.setItem(
      getStorageKey(storeId),
      JSON.stringify(Array.from(byKey.values())),
    );
  } catch {
    // ignore storage errors
  }
}
