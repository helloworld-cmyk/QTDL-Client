import { uploadDataset } from "@/lib/api";
import { todayIso } from "@/lib/format";
import type { PickedFile } from "@/lib/picked";

/**
 * Build and upload a USGS Bronze workspace as a transport bundle (`usgs/workspace-v1`).
 *
 * The server restores a bundle by ordering the concatenated parts into the manifest's
 * `files`, so the workspace directory layout (`grid_huc_inputs/`, `raw/`, `normalized/`)
 * survives — unlike a per-file upload, which only keeps the basename. Parts are uploaded
 * before the manifest, matching `medallion/transport/upload.py` and the server contract in
 * `datasets/usgs/bundle.py` + `medallion/transport/bundle.py`.
 */

const PART_SIZE = 16 * 1024 * 1024;
const MAX_PARTS = 256;
const MAX_FILES = 150_000;
const PREFIX = "usgs/workspace-v1/";
const MANIFEST_NAME = "manifest.json";
export const MANIFEST_KEY = `${PREFIX}manifest`;

const REQUIRED = [
  "catalog.json",
  "checkpoint.sqlite",
  "grid_huc_inputs/grid.csv",
  "grid_huc_inputs/wbd/WBDHU8.gpkg",
] as const;
const OPTIONAL = new Set(["grid_huc_inputs/grid.source.json", "grid_huc_inputs/wbd/wbd_source.json"]);

const utf8 = new TextEncoder();

export interface WorkspaceCheck {
  ok: boolean;
  message: string;
}

export interface BundleProgress {
  percent: number;
  label: string;
}

export interface UsgsBundle {
  manifest: File;
  manifestKey: string;
  parts: File[];
  partKeys: string[];
  sourceDate: string;
  totalBytes: number;
  fileCount: number;
}

/** Mirror the server's `safe_archive_parts`: reject anything that would change when split. */
function isSafeRelPath(path: string): boolean {
  if (!path || path.includes("\\") || path.includes("\0")) return false;
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) return false;
  return path
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== ".." && !part.includes(":"));
}

/** Mirror the server's `usgs.bundle.allowed`: required/optional files plus raw/ and normalized/. */
function isIncluded(path: string): boolean {
  return (
    (REQUIRED as readonly string[]).includes(path) ||
    OPTIONAL.has(path) ||
    path.startsWith("raw/") ||
    path.startsWith("normalized/")
  );
}

/** Re-root the picked files at the directory that holds `checkpoint.sqlite` + `catalog.json`. */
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
  return canonicalize(items).filter((item) => isIncluded(item.path) && isSafeRelPath(item.path));
}

/** A USGS workspace is recognised by its two root files. */
export function isUsgsWorkspace(items: PickedFile[]): boolean {
  const paths = new Set(canonicalize(items).map((item) => item.path));
  return paths.has("checkpoint.sqlite") && paths.has("catalog.json");
}

/** Check that the workspace has everything the server bundle contract requires. */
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

async function sha256(blob: Blob): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("SHA-256 is unavailable — open the console over HTTPS or localhost");
  }
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

interface Inventory {
  version: 1;
  source_date: string;
  files: { path: string; size: number; sha256: string }[];
  parts: { size: number; sha256: string }[];
}

/** Encode the workspace into 16 MiB parts plus a validated manifest. */
export async function buildUsgsBundle(
  items: PickedFile[],
  sourceDate: string = todayIso(),
): Promise<UsgsBundle> {
  const entries = usableEntries(items).sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  if (!entries.length) throw new Error("No files match the USGS workspace bundle layout");
  if (entries.length > MAX_FILES) throw new Error(`Workspace has more than ${MAX_FILES} files`);

  const seen = new Set<string>();
  const files: Inventory["files"] = [];
  for (const entry of entries) {
    const key = entry.path.toLowerCase();
    if (seen.has(key)) throw new Error(`Duplicate workspace path: ${entry.path}`);
    seen.add(key);
    files.push({ path: entry.path, size: entry.file.size, sha256: await sha256(entry.file) });
  }

  const combined = new Blob(entries.map((entry) => entry.file));
  if (combined.size === 0) throw new Error("Workspace bundle is empty");
  const parts: Inventory["parts"] = [];
  const partBlobs: Blob[] = [];
  for (let offset = 0; offset < combined.size; offset += PART_SIZE) {
    if (partBlobs.length >= MAX_PARTS) throw new Error(`Workspace exceeds ${MAX_PARTS} parts`);
    const chunk = combined.slice(offset, Math.min(offset + PART_SIZE, combined.size));
    partBlobs.push(chunk);
    parts.push({ size: chunk.size, sha256: await sha256(chunk) });
  }

  const inventory: Inventory = { version: 1, source_date: sourceDate, files, parts };
  const manifestBytes = utf8.encode(JSON.stringify(inventory));
  const manifestSha = await sha256(new Blob([manifestBytes]));
  const manifest = new File([new Blob([manifestBytes])], MANIFEST_NAME, {
    type: "application/json",
  });
  const names = partBlobs.map((_, index) => String(index).padStart(4, "0"));
  const partFiles = partBlobs.map(
    (blob, index) => new File([blob], `part-${names[index]}.bin`, { type: "application/octet-stream" }),
  );

  return {
    manifest,
    manifestKey: MANIFEST_KEY,
    parts: partFiles,
    partKeys: names.map((name) => `${PREFIX}${manifestSha}/${name}`),
    sourceDate,
    totalBytes: combined.size,
    fileCount: entries.length,
  };
}

export interface UploadBundleOptions {
  sourceDate?: string;
  signal?: AbortSignal;
  onProgress?: (progress: BundleProgress) => void;
}

/** Build then upload a USGS workspace bundle (parts first, manifest last). */
export async function uploadUsgsBundle(
  items: PickedFile[],
  { sourceDate = todayIso(), signal, onProgress }: UploadBundleOptions = {},
): Promise<UsgsBundle> {
  const check = validateUsgsWorkspace(items);
  if (!check.ok) throw new Error(check.message);

  onProgress?.({ percent: 0, label: "Encoding workspace bundle" });
  const bundle = await buildUsgsBundle(items, sourceDate);
  const total = bundle.parts.length + 1;
  let done = 0;
  const report = (label: string) =>
    onProgress?.({ percent: Math.round((done / total) * 100), label });

  for (let index = 0; index < bundle.parts.length; index += 1) {
    report(`Uploading part ${index + 1}/${bundle.parts.length}`);
    await uploadDataset({
      file: bundle.parts[index],
      source: "usgs",
      sourceDate,
      datasetKey: bundle.partKeys[index],
      signal,
    });
    done += 1;
  }

  report("Uploading manifest");
  await uploadDataset({
    file: bundle.manifest,
    source: "usgs",
    sourceDate,
    datasetKey: bundle.manifestKey,
    signal,
  });
  onProgress?.({ percent: 100, label: "Uploaded" });
  return bundle;
}