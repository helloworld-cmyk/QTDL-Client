import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Source } from "@/lib/types";

const DEFAULT_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
const DEFAULT_API_KEY = process.env.NEXT_PUBLIC_COLLECTOR_API_KEY ?? "";

/** Empty string means "no default" — the user must pick a source per upload. */
export type SourceSelection = Source | "";

interface SettingsState {
  baseUrl: string;
  apiKey: string;
  defaultSource: SourceSelection;
  concurrency: number;
  hasHydrated: boolean;
  setBaseUrl: (value: string) => void;
  setApiKey: (value: string) => void;
  setDefaultSource: (value: SourceSelection) => void;
  setConcurrency: (value: number) => void;
  markHydrated: () => void;
}

type PersistedSettings = Pick<
  SettingsState,
  "baseUrl" | "defaultSource" | "concurrency"
>;

/**
 * Connection + upload defaults. Connection details persist to localStorage; the API key
 * is intentionally kept in memory only (partialize) so it is never written to disk.
 */
export const useSettingsStore = create<SettingsState>()(
  persist<SettingsState, [], [], PersistedSettings>(
    (set) => ({
      baseUrl: DEFAULT_BASE_URL,
      apiKey: DEFAULT_API_KEY,
      defaultSource: "",
      concurrency: 10,
      hasHydrated: false,
      setBaseUrl: (baseUrl) => set({ baseUrl: baseUrl.trim() }),
      setApiKey: (apiKey) => set({ apiKey }),
      setDefaultSource: (defaultSource) => set({ defaultSource }),
      setConcurrency: (concurrency) =>
        set({ concurrency: Math.min(100, Math.max(1, Math.round(concurrency) || 1)) }),
      markHydrated: () => set({ hasHydrated: true }),
    }),
    {
      name: "qtdl.settings",
      version: 3,
      partialize: (state): PersistedSettings => ({
        baseUrl: state.baseUrl,
        defaultSource: state.defaultSource,
        concurrency: state.concurrency,
      }),
      // Older versions shipped with a hard-coded "usdm" default; clear it so a
      // persisted source does not preselect the upload target.
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<PersistedSettings>;
        if (version < 1) {
          state.defaultSource = "";
        }
        if (version < 3) {
          state.concurrency = 10;
        }
        return state as PersistedSettings;
      },
      onRehydrateStorage: () => (state) => {
        state?.markHydrated();
      },
    },
  ),
);