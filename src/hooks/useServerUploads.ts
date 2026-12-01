"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { UPLOADS_PAGE_SIZE, listUploads } from "@/lib/api";
import { useSettingsStore } from "@/store/settings";

/**
 * GET /uploads as an infinite query keyed by the active source filter, enabled once an
 * API key is set. Pages of `UPLOADS_PAGE_SIZE` load lazily; the server's total count in
 * `lastPage.total` stops paging once every row has been fetched.
 */
export function useServerUploads(source: string) {
  const apiKey = useSettingsStore((state) => state.apiKey);
  const hasKey = apiKey.trim().length > 0;

  return useInfiniteQuery({
    queryKey: ["uploads", source],
    enabled: hasKey,
    staleTime: 15_000,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      listUploads({
        source: source || undefined,
        limit: UPLOADS_PAGE_SIZE,
        offset: pageParam,
      }),
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, page) => sum + page.items.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
  });
}
