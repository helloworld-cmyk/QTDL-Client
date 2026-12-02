"use client";

import { useState } from "react";
import { useServerUploads } from "@/hooks/useServerUploads";
import { useSentinel } from "@/hooks/useSentinel";
import { useSettingsStore } from "@/store/settings";
import { SOURCES } from "@/lib/types";
import { cn } from "@/lib/cn";
import { formatBytes, formatDateTime, shortHash } from "@/lib/format";
import { toApiError } from "@/lib/api";
import { Button, Card, CardHeader } from "@/components/ui";
import {
  AlertTriangleIcon,
  LockIcon,
  RefreshIcon,
  ServerIcon,
  SpinnerIcon,
} from "@/components/icons";

export function ServerInventory() {
  const hasKey = useSettingsStore((state) => state.apiKey.trim().length > 0);
  const [filter, setFilter] = useState("");

  const query = useServerUploads(filter);
  const pages = query.data?.pages ?? [];
  const byFileId = new Map<string, (typeof pages)[number]["items"][number]>();
  for (const meta of pages.flatMap((page) => page.items)) {
    if (!byFileId.has(meta.file_id)) byFileId.set(meta.file_id, meta);
  }
  const items = [...byFileId.values()];
  const total = pages[0]?.total ?? items.length;
  const totalBytes = items.reduce((sum, meta) => sum + (meta.size_bytes ?? 0), 0);
  const error = query.error ? toApiError(query.error) : null;
  const hasMore = query.hasNextPage;
  const partial = items.length < total;

  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };

  const sentinelRef = useSentinel<HTMLLIElement>(loadMore, hasMore, items.length);

  return (
    <Card className="flex max-h-[calc(100vh_-_9rem)] flex-col">
      <CardHeader
        title="Server inventory"
        subtitle={
          hasKey
            ? query.isSuccess
              ? `${partial ? `${items.length} of ${total}` : total} file${
                  total === 1 ? "" : "s"
                } · ${formatBytes(totalBytes)}`
              : "Loading ingested files…"
            : "Authentication required"
        }
        icon={<ServerIcon className="h-4 w-4" />}
        actions={
          hasKey ? (
            <Button
              variant="ghost"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
              title="Refresh inventory"
            >
              {query.isFetching ? (
                <SpinnerIcon className="h-4 w-4" />
              ) : (
                <RefreshIcon className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          ) : null
        }
      />

      {hasKey ? (
        <div className="flex flex-wrap gap-1.5 border-b border-border px-4 py-2.5">
          <FilterChip label="All" active={filter === ""} onClick={() => setFilter("")} />
          {SOURCES.map((source) => (
            <FilterChip
              key={source}
              label={source}
              active={filter === source}
              onClick={() => setFilter(source)}
            />
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!hasKey ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-muted-foreground">
            <LockIcon className="h-8 w-8 text-border-strong" />
            <p>Add a collector API key in Settings to list ingested files.</p>
          </div>
        ) : query.isLoading ? (
          <ul className="divide-y divide-border">
            {[0, 1, 2].map((row) => (
              <li key={row} className="px-4 py-3">
                <div className="shimmer h-4 w-2/3 rounded bg-muted" />
                <div className="shimmer mt-2 h-3 w-1/3 rounded bg-muted" />
              </li>
            ))}
          </ul>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <AlertTriangleIcon className="h-7 w-7 text-danger" />
            <p className="text-sm text-danger">{error.message}</p>
            <Button variant="secondary" onClick={() => query.refetch()}>
              <RefreshIcon className="h-4 w-4" />
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-muted-foreground">
            <ServerIcon className="h-8 w-8 text-border-strong" />
            <p>No ingested files found{filter ? ` for source “${filter}”` : ""}.</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((meta) => (
              <li key={meta.file_id} className="px-4 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{meta.original_filename}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      <span className="font-mono">{meta.source}</span> · {meta.source_date} ·{" "}
                      {formatBytes(meta.size_bytes)} · rev {meta.revision}
                      {!meta.is_current ? " · not current" : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(meta.received_at)}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {shortHash(meta.sha256)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
            {hasMore ? <li ref={sentinelRef} aria-hidden="true" className="h-px" /> : null}
            {query.isFetchingNextPage ? (
              <li className="flex items-center justify-center gap-2 px-4 py-3 text-xs text-muted-foreground">
                <SpinnerIcon className="h-3.5 w-3.5" />
                Loading more...
              </li>
            ) : null}
          </ul>
        )}
      </div>

      {hasKey && items.length > 0 ? (
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
          <p className="text-xs text-muted-foreground">
            Showing {items.length} of {total} files.
          </p>
          {hasMore ? (
            <Button
              variant="secondary"
              onClick={loadMore}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? (
                <SpinnerIcon className="h-4 w-4" />
              ) : (
                <RefreshIcon className="h-4 w-4" />
              )}
              Load more
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        active
          ? "border-accent/40 bg-accent/10 text-accent"
          : "border-border bg-surface text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}
