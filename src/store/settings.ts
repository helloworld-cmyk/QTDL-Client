import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Source } from "@/lib/types";

const DEFAULT_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

interface SettingsState {
  baseUrl: string;
  apiKey: string;
  defaultSource: Source;
  defaultDatasetKey: string;
  concurrency: number;
  hasHydrated: boolean;
  setBaseUrl: (value: string) => void;
  setApiKey: (value: string) => void;
  setDefaultSource: (value: Source) => void;
  setDefaultDatasetKey: (value: string) => void;
  setConcurrency: (value: number) => void;
  markHydrated: () => void;
}

/**
 * Connection + upload defaults. Connection details persist to localStorage; the API key
 * is intentionally kept in memory only (partialize) so it is never written to disk.
 */
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      baseUrl: DEFAULT_BASE_URL,
      apiKey: "",
      defaultSource: "usdm",
      defaultDatasetKey: "",
      concurrency: 2,
      hasHydrated: false,
      setBaseUrl: (baseUrl) => set({ baseUrl: baseUrl.trim() }),
      setApiKey: (apiKey) => set({ apiKey }),
      setDefaultSource: (defaultSource) => set({ defaultSource }),
      setDefaultDatasetKey: (defaultDatasetKey) => set({ defaultDatasetKey }),
      setConcurrency: (concurrency) =>
        set({ concurrency: Math.min(4, Math.max(1, Math.round(concurrency) || 1)) }),
      markHydrated: () => set({ hasHydrated: true }),
    }),
    {
      name: "qtdl.settings",
      partialize: (state) => ({
        baseUrl: state.baseUrl,
        defaultSource: state.defaultSource,
        defaultDatasetKey: state.defaultDatasetKey,
        concurrency: state.concurrency,
      }),
      onRehydrateStorage: () => (state) => {
        state?.markHydrated();
      },
    },
  ),
);