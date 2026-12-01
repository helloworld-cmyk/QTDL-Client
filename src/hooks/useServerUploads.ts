"use client";

import { useQuery } from "@tanstack/react-query";
import { listUploads } from "@/lib/api";
import { useSettingsStore } from "@/store/settings";

/** GET /uploads, keyed by the active source filter; enabled once an API key is set. */
export function useServerUploads(source: string) {
  const apiKey = useSettingsStore((state) => state.apiKey);
  const hasKey = apiKey.trim().length > 0;

  return useQuery({
    queryKey: ["uploads", source],
    queryFn: () => listUploads(source || undefined),
    enabled: hasKey,
    staleTime: 15_000,
  });
}