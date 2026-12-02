export const SOURCES = ["usdm", "noaa", "usgs", "nldas"] as const;
export type Source = (typeof SOURCES)[number];

/** Server response payload from POST /upload (IngestionResponse). */
export interface FileMetadata {
  file_id: string;
  client_id: string;
  source: string;
  source_date: string;
  dataset_key: string;
  original_filename: string;
  stored_path: string;
  sha256: string;
  size_bytes: number;
  received_at: string;
  status: string;
  revision: number;
  previous_file_id?: string | null;
  is_current: boolean;
  error_message?: string | null;
  s3_bucket?: string | null;
  s3_object_key?: string | null;
  s3_version_id?: string | null;
}

export interface IngestionResponse {
  status: string;
  message: string;
  metadata: FileMetadata | null;
}

export type QueueStatus =
  | "queued"
  | "uploading"
  | "verified"
  | "duplicate"
  | "error"
  | "cancelled";

export interface QueueItem {
  id: string;
  file: File;
  source: Source;
  sourceDate: string;
  datasetKey: string;
  /** NLDAS product inferred from the filename, for display only. */
  product?: string | null;
  /** NLDAS observation hour (UTC) inferred from the filename, for display only. */
  hour?: string | null;
  status: QueueStatus;
  progress: number;
  loadedBytes: number;
  totalBytes: number;
  response?: IngestionResponse;
  error?: string;
  httpStatus?: number;
  retryable?: boolean;
  createdAt: number;
  finishedAt?: number;
}

export interface ReadinessResult {
  ok: boolean;
  status: string;
  detail?: string;
}