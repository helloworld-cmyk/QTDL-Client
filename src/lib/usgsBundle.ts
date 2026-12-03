import { uploadDataset, toApiError, type UploadInput } from "@/lib/api";
import { todayIso } from "@/lib/format";
import type { PickedFile } from "@/lib/picked";
import { Sha256, sha256Hex, toHex } from "@/lib/sha256";

const PART_SIZE = 16 * 1024 * 1024;
const MAX_PARTS = 256;
const MAX_FILES = 150_000;
const PREFIX = "usgs/workspace-v1/";
const MANIFEST_NAME = "manifest.json";
const CACHE_DB = "qtdl-usgs-bundles";
const CACHE_VERSION = 1;
const BUNDLE_STORE = "bundles";
const PROGRESS_STORE = "progress";
const RETRY_ATTEMPTS = 4;

export const MANIFEST_KEY = `${PREFIX}manifest`;

const REQUIRED = [
  "catalog.json",
  "checkpoint.sqlite",
  "grid_huc_inputs/grid.csv",
  "grid_huc_inputs/wbd/WBDHU8.gpkg",
] as const;
const OPTIONAL = new Set(["grid_huc_inputs/grid.source.json", "grid_huc_inputs/wbd/wbd_source.json"]);

const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder();

const asBlobPart = (bytes: Uint8Array): BlobPart => bytes as unknown as BlobPart;

export interface WorkspaceCheck {
  ok: boolean;
  message: string;
}

export interface WorkspaceSummary {
  fileCount: number;
  totalBytes: number;
}

export interface BundleProgress {
  percent: number;
  label: string;
}

interface FileInventory {
  path: string;
  size: number;
  sha256: string;
}

interface PartInventory {
  size: number;
  sha256: string;
}

export interface Inventory {
  version: 1;
  source_date: string;
  files: FileInventory[];
  parts: PartInventory[];
}

export interface UsgsBundle {
  manifest: File;
  manifestKey: string;
  manifestSha256: string;
  inventory: Inventory;
  sourceDate: string;
  totalBytes: number;
  fileCount: number;
  partCount: number;
  cacheId: string;
}

interface CachedBundle {
  id: string;
  sourceDate: string;
  manifest: Uint8Array;
  manifestSha256: string;
  createdAt: number;
}

interface CachedProgress {
  id: string;
  uploaded: number[];
}

let databasePromise: Promise<IDBDatabase | null> | null = null;

function isSafeRelPath(path: string): boolean {
  if (!path || path.includes("\\") || path.includes("\0")) return false;
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) return false;
  return path
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== ".." && !part.includes(":"));
}

function isIncluded(path: string): boolean {
  return (
    (REQUIRED as readonly string[]).includes(path) ||
    OPTIONAL.has(path) ||
    path.startsWith("raw/") ||
    path.startsWith("normalized/")
  );
}

function canonicalize(items: PickedFile[]): PickedFile[] {
  const paths = items.map((item) => item.path);
  if (paths.includes("checkpoint.sqlite") && paths.includes("catalog.json")) return items;

  const dirs = new Set<string>();
  for (const path of paths) {
    const parts = path.split("/");
    const name = parts.pop();
    if (name === "checkpoint.sqlite" || name === "catalog.json") dirs.add(parts.join("/"));
  }
  for (const dir of dirs) {
    const base = dir ? `${dir}/` : "";
    if (paths.includes(`${base}checkpoint.sqlite`) && paths.includes(`${base}catalog.json`)) {
      return items
        .map((item) => ({
          ...item,
          path: dir && item.path.startsWith(base) ? item.path.slice(base.length) : item.path,
        }))
        .filter((item) => item.path.length > 0);
    }
  }
  return items;
}

function usableEntries(items: PickedFile[]): PickedFile[] {
  return canonicalize(items).filter((item) => {
    if (!isIncluded(item.path) || !isSafeRelPath(item.path)) return false;
    return !item.path.split("/").some((part) => part === ".DS_Store");
  });
}

const byPath = (left: PickedFile, right: PickedFile) =>
  left.path < right.path ? -1 : left.path > right.path ? 1 : 0;

export function isUsgsWorkspace(items: PickedFile[]): boolean {
  const paths = new Set(canonicalize(items).map((item) => item.path));
  return paths.has("checkpoint.sqlite") && paths.has("catalog.json");
}

export function looksLikeUsgsWorkspace(items: PickedFile[]): boolean {
  return canonicalize(items).some((item) => {
    const path = item.path;
    return (
      path === "checkpoint.sqlite" ||
      path === "catalog.json" ||
      path.startsWith("raw/") ||
      path.startsWith("normalized/") ||
      path.startsWith("grid_huc_inputs/") ||
      path.endsWith(".parquet") ||
      path.endsWith(".gpkg")
    );
  });
}

export function summarizeUsgsWorkspace(items: PickedFile[]): WorkspaceSummary {
  const entries = usableEntries(items);
  return {
    fileCount: entries.length,
    totalBytes: entries.reduce((total, item) => total + item.file.size, 0),
  };
}

export function validateUsgsWorkspace(items: PickedFile[]): WorkspaceCheck {
  const entries = usableEntries(items);
  const paths = new Set(entries.map((item) => item.path));
  const missing: string[] = REQUIRED.filter((path) => !paths.has(path));
  if (!entries.some((item) => item.path.startsWith("raw/"))) {
    missing.push("raw/**/*.json.gz");
  }
  if (!entries.some((item) => item.path.startsWith("normalized/") && item.path.endsWith(".parquet"))) {
    missing.push("normalized/region=*/year=*/*.parquet");
  }
  if (missing.length) {
    return { ok: false, message: `Workspace is missing: ${missing.join(", ")}` };
  }
  return { ok: true, message: "" };
}

function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function openCache(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!databasePromise) {
    databasePromise = new Promise((resolve) => {
      const request = indexedDB.open(CACHE_DB, CACHE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(BUNDLE_STORE)) {
          database.createObjectStore(BUNDLE_STORE, { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains(PROGRESS_STORE)) {
          database.createObjectStore(PROGRESS_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          databasePromise = null;
        };
        resolve(database);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }
  return databasePromise;
}

async function readCache<T>(store: string, id: string): Promise<T | null> {
  const database = await openCache();
  if (!database) return null;
  const transaction = database.transaction(store, "readonly");
  const result = await requestAsPromise(transaction.objectStore(store).get(id));
  return (result as T | undefined) ?? null;
}

async function writeCache(store: string, value: unknown): Promise<void> {
  const database = await openCache();
  if (!database) return;
  const transaction = database.transaction(store, "readwrite");
  await requestAsPromise(transaction.objectStore(store).put(value));
}

async function deleteCache(store: string, id: string): Promise<void> {
  const database = await openCache();
  if (!database) return;
  const transaction = database.transaction(store, "readwrite");
  await requestAsPromise(transaction.objectStore(store).delete(id));
}

async function loadCachedBundle(id: string): Promise<CachedBundle | null> {
  try {
    return await readCache<CachedBundle>(BUNDLE_STORE, id);
  } catch {
    return null;
  }
}

async function saveCachedBundle(bundle: CachedBundle): Promise<void> {
  try {
    await writeCache(BUNDLE_STORE, bundle);
  } catch {
    return;
  }
}

async function loadCachedProgress(id: string): Promise<number[]> {
  try {
    const record = await readCache<CachedProgress>(PROGRESS_STORE, id);
    return Array.isArray(record?.uploaded) ? record.uploaded : [];
  } catch {
    return [];
  }
}

async function saveCachedProgress(id: string, uploaded: Iterable<number>): Promise<void> {
  try {
    await writeCache(PROGRESS_STORE, { id, uploaded: [...uploaded].sort((a, b) => a - b) });
  } catch {
    return;
  }
}

async function clearCachedBundle(id: string): Promise<void> {
  try {
    await Promise.all([deleteCache(BUNDLE_STORE, id), deleteCache(PROGRESS_STORE, id)]);
  } catch {
    return;
  }
}

function cacheId(entries: PickedFile[], sourceDate: string): string {
  const hasher = new Sha256();
  for (const entry of entries) {
    hasher.update(
      utf8.encode(`${entry.path}\0${entry.file.size}\0${entry.file.lastModified}\n`),
    );
  }
  hasher.update(utf8.encode(sourceDate));
  return `${sourceDate}:${toHex(hasher.digest())}`;
}

function isInventory(value: unknown): value is Inventory {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<Inventory>;
  return (
    candidate.version === 1 &&
    typeof candidate.source_date === "string" &&
    Array.isArray(candidate.files) &&
    Array.isArray(candidate.parts)
  );
}

function inventoryMatches(inventory: Inventory, entries: PickedFile[], sourceDate: string): boolean {
  if (inventory.source_date !== sourceDate) return false;
  if (inventory.files.length !== entries.length || inventory.parts.length === 0) return false;
  for (let index = 0; index < entries.length; index += 1) {
    const file = inventory.files[index];
    const entry = entries[index];
    if (file.path !== entry.path || file.size !== entry.file.size) return false;
  }
  const fileBytes = inventory.files.reduce((total, file) => total + file.size, 0);
  const partBytes = inventory.parts.reduce((total, part) => total + part.size, 0);
  return fileBytes === partBytes;
}

function decodeInventory(bytes: Uint8Array): Inventory | null {
  try {
    const value = JSON.parse(utf8Decoder.decode(bytes)) as unknown;
    return isInventory(value) ? value : null;
  } catch {
    return null;
  }
}

async function hashWorkspace(
  entries: PickedFile[],
  sourceDate: string,
  onProgress?: (percent: number) => void,
): Promise<Inventory> {
  const files: FileInventory[] = [];
  const parts: PartInventory[] = [];
  const totalBytes = entries.reduce((total, entry) => total + entry.file.size, 0);
  let processed = 0;
  let reported = -1;
  let partHasher = new Sha256();
  let partSize = 0;

  const report = () => {
    if (!onProgress) return;
    const percent = totalBytes ? Math.floor((processed / totalBytes) * 100) : 100;
    if (percent !== reported) {
      reported = percent;
      onProgress(percent);
    }
  };

  for (const entry of entries) {
    const fileHasher = new Sha256();
    const size = entry.file.size;
    if (size > 0) {
      const reader = entry.file.stream().getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.length === 0) continue;
          fileHasher.update(value);
          let offset = 0;
          while (offset < value.length) {
            const take = Math.min(PART_SIZE - partSize, value.length - offset);
            partHasher.update(value.subarray(offset, offset + take));
            partSize += take;
            offset += take;
            if (partSize === PART_SIZE) {
              parts.push({ size: partSize, sha256: toHex(partHasher.digest()) });
              if (parts.length > MAX_PARTS) {
                throw new Error(`Workspace exceeds ${MAX_PARTS} parts`);
              }
              partHasher = new Sha256();
              partSize = 0;
            }
          }
          processed += value.length;
          report();
        }
      } finally {
        reader.releaseLock();
      }
    }
    files.push({ path: entry.path, size, sha256: toHex(fileHasher.digest()) });
    report();
  }

  if (partSize > 0) {
    parts.push({ size: partSize, sha256: toHex(partHasher.digest()) });
  }
  if (parts.length === 0) throw new Error("Workspace bundle is empty");
  return { version: 1, source_date: sourceDate, files, parts };
}

function createBundle(
  inventory: Inventory,
  manifestBytes: Uint8Array,
  manifestSha256: string,
  sourceDate: string,
  totalBytes: number,
  id: string,
): UsgsBundle {
  return {
    manifest: new File([asBlobPart(manifestBytes)], MANIFEST_NAME, { type: "application/json" }),
    manifestKey: MANIFEST_KEY,
    manifestSha256,
    inventory,
    sourceDate,
    totalBytes,
    fileCount: inventory.files.length,
    partCount: inventory.parts.length,
    cacheId: id,
  };
}

export async function buildUsgsBundle(
  items: PickedFile[],
  sourceDate: string = todayIso(),
  onProgress?: (percent: number) => void,
): Promise<UsgsBundle> {
  const entries = usableEntries(items).sort(byPath);
  if (!entries.length) throw new Error("No files match the USGS workspace bundle layout");
  if (entries.length > MAX_FILES) throw new Error(`Workspace has more than ${MAX_FILES} files`);

  const seen = new Set<string>();
  for (const entry of entries) {
    const key = entry.path.toLowerCase();
    if (seen.has(key)) throw new Error(`Duplicate workspace path: ${entry.path}`);
    seen.add(key);
  }

  const totalBytes = entries.reduce((total, entry) => total + entry.file.size, 0);
  if (totalBytes === 0) throw new Error("Workspace bundle is empty");
  const id = cacheId(entries, sourceDate);
  const cached = await loadCachedBundle(id);
  if (cached) {
    const inventory = decodeInventory(cached.manifest);
    if (inventory && inventoryMatches(inventory, entries, sourceDate)) {
      onProgress?.(100);
      return createBundle(inventory, cached.manifest, cached.manifestSha256, sourceDate, totalBytes, id);
    }
  }

  const inventory = await hashWorkspace(entries, sourceDate, onProgress);
  const manifestBytes = utf8.encode(JSON.stringify(inventory));
  if (manifestBytes.length > PART_SIZE) {
    throw new Error("Workspace manifest exceeds the 16 MiB bundle budget; use the server CLI uploader");
  }
  const manifestSha256 = sha256Hex(manifestBytes);
  await saveCachedBundle({
    id,
    sourceDate,
    manifest: manifestBytes,
    manifestSha256,
    createdAt: Date.now(),
  });
  onProgress?.(100);
  return createBundle(inventory, manifestBytes, manifestSha256, sourceDate, totalBytes, id);
}

class BundleIntegrityError extends Error {}

const sleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

async function uploadWithRetry(input: UploadInput, expectedSha256: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt += 1) {
    if (input.signal?.aborted) throw new Error("Upload cancelled");
    try {
      const response = await uploadDataset(input);
      if (response.status !== "VERIFIED" && response.status !== "DUPLICATE") {
        throw new BundleIntegrityError(`Unexpected upload status: ${response.status}`);
      }
      if (!response.metadata || response.metadata.sha256 !== expectedSha256) {
        throw new BundleIntegrityError("Upload receipt does not match the workspace inventory");
      }
      return response;
    } catch (error) {
      if (error instanceof BundleIntegrityError) throw error;
      if (input.signal?.aborted) throw error;
      const apiError = toApiError(error);
      if (!apiError.retryable || attempt === RETRY_ATTEMPTS - 1) throw error;
      lastError = error;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastError ?? new Error("Upload failed");
}

export interface UploadBundleOptions {
  sourceDate?: string;
  signal?: AbortSignal;
  onProgress?: (progress: BundleProgress) => void;
}

export async function uploadUsgsBundle(
  items: PickedFile[],
  { sourceDate = todayIso(), signal, onProgress }: UploadBundleOptions = {},
): Promise<UsgsBundle> {
  const check = validateUsgsWorkspace(items);
  if (!check.ok) throw new Error(check.message);

  const entries = usableEntries(items).sort(byPath);
  const progressed = (percent: number) =>
    onProgress?.({
      percent: Math.round(percent * 0.4),
      label: `Hashing workspace ${percent}%`,
    });

  const bundle = await buildUsgsBundle(items, sourceDate, progressed);
  const uploaded = new Set(await loadCachedProgress(bundle.cacheId));
  const totalParts = bundle.inventory.parts.length;
  const totalSteps = totalParts + 1;
  let partIndex = 0;
  let partSize = 0;
  let buffers: Uint8Array[] = [];
  let done = 0;

  const report = (label: string) =>
    onProgress?.({
      percent: 40 + Math.round((done / totalSteps) * 60),
      label,
    });

  const flushPart = async () => {
    const index = partIndex;
    partIndex += 1;
    const part = bundle.inventory.parts[index];
    if (!part) {
      throw new BundleIntegrityError("Workspace part count mismatch");
    }
    if (!uploaded.has(index)) {
      const name = String(index).padStart(4, "0");
      const file = new File(buffers.map(asBlobPart), `part-${name}.bin`, {
        type: "application/octet-stream",
      });
      if (file.size !== part.size) {
        throw new BundleIntegrityError(`Workspace part ${index} changed while uploading`);
      }
      await uploadWithRetry(
        {
          file,
          source: "usgs",
          sourceDate,
          datasetKey: `${PREFIX}${bundle.manifestSha256}/${name}`,
          signal,
        },
        part.sha256,
      );
      uploaded.add(index);
      await saveCachedProgress(bundle.cacheId, uploaded);
    }
    buffers = [];
    partSize = 0;
    done += 1;
    report(`Uploading part ${index + 1}/${totalParts}`);
  };

  try {
    for (const entry of entries) {
      if (!entry.file.size) continue;
      const reader = entry.file.stream().getReader();
      try {
        for (;;) {
          const { done: finished, value } = await reader.read();
          if (finished) break;
          if (!value || value.length === 0) continue;
          let offset = 0;
          while (offset < value.length) {
            const take = Math.min(PART_SIZE - partSize, value.length - offset);
            const slice = value.subarray(offset, offset + take);
            if (!uploaded.has(partIndex)) buffers.push(slice);
            partSize += take;
            offset += take;
            if (partSize === PART_SIZE) await flushPart();
          }
        }
      } finally {
        reader.releaseLock();
      }
    }
    if (partSize > 0) await flushPart();
    if (partIndex !== totalParts) throw new BundleIntegrityError("Workspace part count mismatch");

    report("Uploading manifest");
    await uploadWithRetry(
      {
        file: bundle.manifest,
        source: "usgs",
        sourceDate,
        datasetKey: bundle.manifestKey,
        signal,
      },
      bundle.manifestSha256,
    );
    done += 1;
    await clearCachedBundle(bundle.cacheId);
    onProgress?.({ percent: 100, label: "Uploaded" });
    return bundle;
  } catch (error) {
    if (error instanceof BundleIntegrityError) await clearCachedBundle(bundle.cacheId);
    throw error;
  }
}