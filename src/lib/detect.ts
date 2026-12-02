import type { Source } from "@/lib/types";
import { todayIso } from "@/lib/format";

/**
 * Filename-driven upload detection.
 *
 * The v2 bucket layout partitions Bronze/Silver/Serving by `source/product/date/hour`.
 * The server derives `product` and `observation_time` from the uploaded filename and
 * `source_date`, so the client only needs to send the right `source`, `source_date` and
 * `dataset_key` per file. These helpers mirror the server's parsers so the review table
 * can preview exactly what the server will infer.
 *
 * NLDAS and USDM embed the observation date in the filename; USGS carries it in its crawl
 * metadata. NOAA CPC files are a multi-file crawl snapshot, so every file of one crawl must
 * share the same `source_date`. The server partitions Bronze by it as
 * `ingest_date=<source_date>/` and only builds a snapshot when the manifest and every kept
 * file land in the same partition, so NOAA defaults to the ingest date (today) instead of
 * the latest observation inside each file. The observed date is still shown for reference.
 */

export type DetectionConfidence = "detected" | "partial" | "unknown";

export interface FileDetection {
  /** Detected dataset source, or "" when it cannot be inferred and must be chosen. */
  source: Source | "";
  /** Observation/publication date (YYYY-MM-DD) actually sent as `source_date`. */
  sourceDate: string;
  /** Optional logical key; "" lets the server fall back to the file basename. */
  datasetKey: string;
  /** NLDAS product inferred from the filename (server reads this too). */
  product: "fora" | "noah" | null;
  /** NLDAS observation hour (UTC, "00".."23") inferred from the filename. */
  hour: string | null;
  confidence: DetectionConfidence;
  /** Short human-readable explanation shown next to the detected values. */
  note: string;
}

const NLDAS_PATTERN = /^nldas_(fora|noah)0125_h\.a(\d{8})\.(\d{4})/i;
const NLDAS_PREFIX = /^nldas[_-]/i;
const USDM_PATTERN = /^usdm_(\d{8})(?:_([iom]))?\./i;
const USDM_PREFIX = /^usdm[_-]/i;
const NOAA_DAILY_PATTERN = /^norm\.daily\.(ao|nao|pna)\./i;
const NOAA_ENSO_PATTERN = /^wksst\d+\.for$/i;
const NOAA_FILE = /^(norm\.daily\..*\.csv|wksst\d+\.for)$/i;
const USGS_FILE =
  /^(usgs-\d+.*|raw\.json\.gz|page-\d+\.json\.gz|.*\.meta\.json|catalog\.json|checkpoint\.sqlite|discovery_manifest\.json|crawl_manifest\.json|quality\.json|raw_audit\.json|workflow_status\.json|unresolved_jobs\.json|grid\.csv|grid\.source\.json|wbd_source\.json|.*\.gpkg)$/i;

/** True for a real calendar date in strict `YYYY-MM-DD` form. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isoFromCompact(compact: string): string {
  const iso = `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
  return isIsoDate(iso) ? iso : "";
}

const NOAA_MONTHS: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
};

/** Bytes read from the end of a NOAA file when sniffing its latest observation. */
const NOAA_TAIL_BYTES = 64 * 1024;

/** Last `YYYY,M,D` row of a NOAA CPC daily teleconnection CSV (latest observation). */
export function latestDailyCsvDate(text: string): string {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const match = lines[i].match(/^\s*(\d{4}),(\d{1,2}),(\d{1,2})(?:,|$)/);
    if (!match) continue;
    const iso = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
    if (isIsoDate(iso)) return iso;
  }
  return "";
}

/** Last `DDMMMYYYY` week date of a NOAA wksst `.for` file (latest Wednesday). */
export function latestEnsoWeekDate(text: string): string {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const match = lines[i].match(/(\d{2})([A-Za-z]{3})(\d{4})/);
    if (!match) continue;
    const month = NOAA_MONTHS[match[2].toUpperCase()];
    if (!month) continue;
    const iso = `${match[3]}-${String(month).padStart(2, "0")}-${match[1]}`;
    if (isIsoDate(iso)) return iso;
  }
  return "";
}

/** Read the tail of a NOAA file and return its latest observation date, for display only. */
async function readNoaaDate(file: File, kind: "daily" | "enso"): Promise<string> {
  try {
    const blob = file.size > NOAA_TAIL_BYTES ? file.slice(file.size - NOAA_TAIL_BYTES) : file;
    const text = await blob.text();
    return kind === "enso" ? latestEnsoWeekDate(text) : latestDailyCsvDate(text);
  } catch {
    return "";
  }
}

/** Decompressed-byte cap so one huge archive cannot stall the review table. */
const USGS_GZIP_LIMIT = 16 * 1024 * 1024;

/** Decompress a gzip member to text, stopping at the cap (returns "" when unsupported). */
async function readGzipText(file: File, limit = USGS_GZIP_LIMIT): Promise<string> {
  if (typeof DecompressionStream === "undefined") return "";
  const reader = file.stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        break;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return text;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isoDateOnly(value: unknown): string {
  if (typeof value !== "string") return "";
  const iso = value.slice(0, 10);
  return isIsoDate(iso) ? iso : "";
}

/** `config.end` of a USGS discovery/crawl manifest (requested observation range end). */
export function usgsCrawlEndDate(text: string): string {
  const config = parseJsonObject(text)?.config;
  return isoDateOnly(
    config && typeof config === "object" ? (config as Record<string, unknown>).end : undefined,
  );
}

/** `scope.end` of a USGS quality report. */
export function usgsScopeEndDate(text: string): string {
  const scope = parseJsonObject(text)?.scope;
  return isoDateOnly(
    scope && typeof scope === "object" ? (scope as Record<string, unknown>).end : undefined,
  );
}

/** End of the `datetime=START/END` query range stored in a USGS raw `*.meta.json` URL. */
export function usgsMetaRangeEnd(text: string): string {
  const url = parseJsonObject(text)?.url;
  if (typeof url !== "string") return "";
  const match = url.match(/[?&]datetime=([^&]+)/i);
  if (!match) return "";
  let range = match[1];
  try {
    range = decodeURIComponent(range);
  } catch {
    // keep the raw value when the percent-encoding is malformed
  }
  return isoDateOnly(range.split("/")[1]);
}

/** Latest `properties.time` in a (possibly size-capped) USGS raw FeatureCollection. */
export function usgsRawMaxDate(text: string): string {
  let max = "";
  for (const match of text.matchAll(/"time"\s*:\s*"(\d{4}-\d{2}-\d{2})"/g)) {
    if (match[1] > max) max = match[1];
  }
  return isIsoDate(max) ? max : "";
}

/** Best-effort observation date from a USGS Bronze workspace file. */
async function readUsgsDate(file: File): Promise<{ date: string; note: string }> {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith(".meta.json")) {
      const date = usgsMetaRangeEnd(await file.text());
      if (date) return { date, note: `USGS range end ${date}` };
    } else if (name === "discovery_manifest.json" || name === "crawl_manifest.json") {
      const date = usgsCrawlEndDate(await file.text());
      if (date) return { date, note: `USGS crawl end ${date}` };
    } else if (name === "quality.json") {
      const date = usgsScopeEndDate(await file.text());
      if (date) return { date, note: `USGS scope end ${date}` };
    } else if (name.endsWith(".json.gz")) {
      const date = usgsRawMaxDate(await readGzipText(file));
      if (date) return { date, note: `USGS latest observation ${date}` };
    }
  } catch {
    return { date: "", note: "" };
  }
  if (name === "catalog.json") {
    return { date: "", note: "USGS catalog has no observation date — defaults to today" };
  }
  return { date: "", note: "" };
}

function usdmLabel(kind: string | undefined): string {
  switch (kind?.toUpperCase()) {
    case "I":
      return " · impacts";
    case "O":
      return " · CONUS";
    default:
      return "";
  }
}

export async function detectFile(
  file: File,
  fallbackSource: Source | "" = "",
): Promise<FileDetection> {
  const name = file.name;

  const nldas = name.match(NLDAS_PATTERN);
  if (nldas) {
    const product = nldas[1].toLowerCase() as "fora" | "noah";
    const sourceDate = isoFromCompact(nldas[2]);
    const rawHour = nldas[3].slice(0, 2);
    const hour = /^\d{2}$/.test(rawHour) && Number(rawHour) < 24 ? rawHour : null;
    return {
      source: "nldas",
      sourceDate,
      datasetKey: "",
      product,
      hour,
      confidence: sourceDate ? "detected" : "partial",
      note: sourceDate
        ? `${product.toUpperCase()} · ${hour ?? "--"}:00 UTC`
        : "Could not read the date/hour from the filename",
    };
  }

  if (NLDAS_PREFIX.test(name)) {
    return {
      source: "nldas",
      sourceDate: "",
      datasetKey: "",
      product: null,
      hour: null,
      confidence: "partial",
      note: "NLDAS filename not recognised — set the date manually",
    };
  }

  const usdm = name.match(USDM_PATTERN);
  if (usdm) {
    const sourceDate = isoFromCompact(usdm[1]);
    return {
      source: "usdm",
      sourceDate,
      datasetKey: "",
      product: null,
      hour: null,
      confidence: sourceDate ? "detected" : "partial",
      note: sourceDate
        ? `USDM week ${sourceDate}${usdmLabel(usdm[2])}`
        : "Could not read the week from the filename",
    };
  }

  if (USDM_PREFIX.test(name)) {
    return {
      source: "usdm",
      sourceDate: "",
      datasetKey: "",
      product: null,
      hour: null,
      confidence: "partial",
      note: "USDM filename not recognised — set the week date manually",
    };
  }

  const noaaDaily = name.match(NOAA_DAILY_PATTERN);
  if (noaaDaily) {
    const indicator = noaaDaily[1].toLowerCase();
    const observed = await readNoaaDate(file, "daily");
    const sourceDate = todayIso();
    return {
      source: "noaa",
      sourceDate,
      datasetKey: `noaa/${indicator}`,
      product: null,
      hour: null,
      confidence: "detected",
      note: observed
        ? `${indicator.toUpperCase()} · ingest ${sourceDate} (latest observation ${observed})`
        : `${indicator.toUpperCase()} · ingest ${sourceDate}`,
    };
  }

  if (NOAA_ENSO_PATTERN.test(name)) {
    const observed = await readNoaaDate(file, "enso");
    const sourceDate = todayIso();
    return {
      source: "noaa",
      sourceDate,
      datasetKey: "noaa/enso",
      product: null,
      hour: null,
      confidence: "detected",
      note: observed
        ? `ENSO · ingest ${sourceDate} (latest week ${observed})`
        : `ENSO · ingest ${sourceDate}`,
    };
  }

  if (NOAA_FILE.test(name)) {
    const observed = await readNoaaDate(file, "daily");
    const sourceDate = todayIso();
    return {
      source: "noaa",
      sourceDate,
      datasetKey: "",
      product: null,
      hour: null,
      confidence: "detected",
      note: observed
        ? `NOAA · ingest ${sourceDate} (latest observation ${observed})`
        : `NOAA · ingest ${sourceDate}`,
    };
  }

  if (USGS_FILE.test(name)) {
    const { date, note } = await readUsgsDate(file);
    const sourceDate = todayIso();
    return {
      source: "usgs",
      sourceDate,
      datasetKey: "",
      product: null,
      hour: null,
      confidence: "detected",
      note: date ? `${note} · ingest ${sourceDate}` : `Ingest ${sourceDate}`,
    };
  }

  return {
    source: fallbackSource,
    sourceDate: todayIso(),
    datasetKey: "",
    product: null,
    hour: null,
    confidence: "unknown",
    note: fallbackSource
      ? "Source taken from your fallback setting — check it"
      : "Source not recognised — choose it manually",
  };
}