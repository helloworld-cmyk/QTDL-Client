import axios from "axios";
import type { FileMetadata, IngestionResponse, ReadinessResult } from "@/lib/types";
import { useSettingsStore } from "@/store/settings";

/**
 * Shared axios instance. Base URL and the `X-API-Key` header are resolved from the
 * settings store at request time, so changing the connection takes effect immediately.
 * An empty base URL means "same origin" and is routed through the Next.js proxy.
 */
export const api = axios.create({ timeout: 180_000 });

api.interceptors.request.use((config) => {
  const { baseUrl, apiKey } = useSettingsStore.getState();
  config.baseURL = baseUrl.trim() || undefined;
  const key = apiKey.trim();
  if (key) {
    config.headers.set("X-API-Key", key);
  }
  return config;
});

export interface UploadInput {
  file: File;
  source: string;
  sourceDate: string;
  datasetKey?: string;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}

/** POST /upload — multipart/form-data with file, source, source_date, dataset_key. */
export async function uploadDataset(input: UploadInput): Promise<IngestionResponse> {
  const form = new FormData();
  form.append("file", input.file, input.file.name);
  form.append("source", input.source);
  form.append("source_date", input.sourceDate);
  if (input.datasetKey && input.datasetKey.trim()) {
    form.append("dataset_key", input.datasetKey.trim());
  }

  const { data } = await api.post<IngestionResponse>("/upload", form, {
    signal: input.signal,
    onUploadProgress: (event) => {
      const total = event.total ?? input.file.size;
      input.onProgress?.(event.loaded, total);
    },
  });
  return data;
}

/** GET /uploads — metadata of ingested files, optionally filtered by source. */
export async function listUploads(source?: string): Promise<FileMetadata[]> {
  const { data } = await api.get<FileMetadata[]>("/uploads", {
    params: source ? { source } : undefined,
  });
  return data;
}

/** GET /readyz — public readiness probe (200 ok / 503 unavailable). */
export async function checkReadiness(): Promise<ReadinessResult> {
  try {
    const response = await api.get<{ status?: string }>("/readyz", {
      validateStatus: () => true,
      timeout: 8_000,
    });
    const status =
      typeof response.data?.status === "string"
        ? response.data.status
        : response.status === 200
          ? "ok"
          : "unavailable";
    return { ok: response.status === 200 && status === "ok", status };
  } catch (error) {
    return {
      ok: false,
      status: "unreachable",
      detail: error instanceof Error ? error.message : undefined,
    };
  }
}

export interface ApiError {
  message: string;
  status?: number;
  retryable: boolean;
}

/** Normalise axios/server errors into a message + retry hint for the UI. */
export function toApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const payload = error.response?.data as { detail?: unknown } | undefined;

    let message = error.message;
    if (payload && typeof payload.detail === "string") {
      message = payload.detail;
    } else if (Array.isArray(payload?.detail)) {
      message = "Validation failed — check the form fields.";
    }

    if (error.code === "ERR_NETWORK") {
      message = "Cannot reach the server (network error).";
    } else if (error.code === "ECONNABORTED") {
      message = "The request timed out.";
    }

    const retryable =
      status === undefined || [408, 425, 429, 500, 502, 503, 504].includes(status);
    return { message, status, retryable };
  }

  return {
    message: error instanceof Error ? error.message : "Unknown error",
    retryable: false,
  };
}