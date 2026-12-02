import { create } from "zustand";
import { toApiError, uploadDataset } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import type { QueueItem, QueueStatus, Source } from "@/lib/types";
import { useSettingsStore } from "@/store/settings";

const controllers = new Map<string, AbortController>();
let sequence = 0;
const makeId = () => `q_${Date.now().toString(36)}_${(sequence++).toString(36)}`;

/**
 * One unit of work. Each file carries its own source/date/dataset_key because the v2
 * layout is per-observation-time (a folder of NLDAS hours spans many dates and products).
 */
export interface EnqueueItem {
  file: File;
  source: Source;
  sourceDate: string;
  datasetKey?: string;
  product?: string | null;
  hour?: string | null;
}

interface QueueState {
  items: QueueItem[];
  isPaused: boolean;
  enqueue: (items: EnqueueItem[]) => void;
  retry: (id: string) => void;
  retryFailed: () => void;
  cancel: (id: string) => void;
  remove: (id: string) => void;
  clearSucceeded: () => void;
  clearFinished: () => void;
  clearAll: () => void;
  setPaused: (paused: boolean) => void;
}

export const useQueueStore = create<QueueState>((set, get) => {
  const patch = (id: string, partial: Partial<QueueItem>) =>
    set((state) => ({
      items: state.items.map((item) =>
        item.id === id ? { ...item, ...partial } : item,
      ),
    }));

  const run = async (id: string) => {
    const item = get().items.find((candidate) => candidate.id === id);
    if (!item || item.status !== "queued") return;

    const controller = new AbortController();
    controllers.set(id, controller);
    patch(id, {
      status: "uploading",
      progress: 0,
      loadedBytes: 0,
      totalBytes: item.file.size,
      error: undefined,
      httpStatus: undefined,
      retryable: undefined,
      finishedAt: undefined,
    });

    try {
      const response = await uploadDataset({
        file: item.file,
        source: item.source,
        sourceDate: item.sourceDate,
        datasetKey: item.datasetKey,
        signal: controller.signal,
        onProgress: (loaded, total) => {
          const progress = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
          patch(id, { loadedBytes: loaded, totalBytes: total, progress });
        },
      });

      const status: QueueStatus = response.status === "DUPLICATE" ? "duplicate" : "verified";
      patch(id, {
        status,
        progress: 100,
        loadedBytes: item.file.size,
        totalBytes: item.file.size,
        response,
        finishedAt: Date.now(),
      });
      void queryClient.invalidateQueries({ queryKey: ["uploads"] });
    } catch (error) {
      if (controller.signal.aborted) {
        patch(id, { status: "cancelled", finishedAt: Date.now() });
      } else {
        const apiError = toApiError(error);
        patch(id, {
          status: "error",
          error: apiError.message,
          httpStatus: apiError.status,
          retryable: apiError.retryable,
          finishedAt: Date.now(),
        });
      }
    } finally {
      controllers.delete(id);
      pump();
    }
  };

  const pump = () => {
    const { items, isPaused } = get();
    if (isPaused) return;
    const capacity = useSettingsStore.getState().concurrency;
    let free = capacity - items.filter((item) => item.status === "uploading").length;
    if (free <= 0) return;
    for (const item of items) {
      if (free <= 0) break;
      if (item.status === "queued") {
        free -= 1;
        void run(item.id);
      }
    }
  };

  return {
    items: [],
    isPaused: false,
    enqueue: (incoming) => {
      if (!incoming.length) return;
      const now = Date.now();
      const created: QueueItem[] = incoming.map((entry) => ({
        id: makeId(),
        file: entry.file,
        source: entry.source,
        sourceDate: entry.sourceDate,
        datasetKey: entry.datasetKey?.trim() ?? "",
        product: entry.product ?? null,
        hour: entry.hour ?? null,
        status: "queued",
        progress: 0,
        loadedBytes: 0,
        totalBytes: entry.file.size,
        createdAt: now,
      }));
      set((state) => ({ items: [...created, ...state.items] }));
      pump();
    },
    retry: (id) => {
      const item = get().items.find((candidate) => candidate.id === id);
      if (!item || item.status === "uploading") return;
      patch(id, {
        status: "queued",
        progress: 0,
        loadedBytes: 0,
        error: undefined,
        httpStatus: undefined,
        retryable: undefined,
        finishedAt: undefined,
      });
      pump();
    },
    retryFailed: () => {
      const failed = get().items.filter((item) => item.status === "error");
      if (!failed.length) return;
      const failedIds = new Set(failed.map((item) => item.id));
      set((state) => ({
        items: state.items.map((item) =>
          failedIds.has(item.id)
            ? {
                ...item,
                status: "queued" as const,
                progress: 0,
                loadedBytes: 0,
                error: undefined,
                httpStatus: undefined,
                retryable: undefined,
                finishedAt: undefined,
              }
            : item,
        ),
      }));
      pump();
    },
    cancel: (id) => {
      controllers.get(id)?.abort();
      const item = get().items.find((candidate) => candidate.id === id);
      if (item && item.status === "queued") {
        patch(id, { status: "cancelled", finishedAt: Date.now() });
      }
    },
    remove: (id) => {
      controllers.get(id)?.abort();
      controllers.delete(id);
      set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
    },
    clearSucceeded: () =>
      set((state) => ({
        items: state.items.filter(
          (item) => item.status !== "verified" && item.status !== "duplicate",
        ),
      })),
    clearFinished: () =>
      set((state) => ({
        items: state.items.filter(
          (item) => item.status === "queued" || item.status === "uploading",
        ),
      })),
    clearAll: () => {
      controllers.forEach((controller) => controller.abort());
      controllers.clear();
      set({ items: [] });
    },
    setPaused: (isPaused) => {
      set({ isPaused });
      if (!isPaused) pump();
    },
  };
});