"use client";

import { useState } from "react";
import { useQueueStore } from "@/store/queue";
import { useSentinel } from "@/hooks/useSentinel";
import { UploadRow } from "@/components/UploadRow";
import { Button, Card, CardHeader } from "@/components/ui";
import { PauseIcon, PlayIcon, RefreshIcon, ServerIcon, TrashIcon } from "@/components/icons";

const PAGE_SIZE = 30;

export function QueueList() {
  const items = useQueueStore((state) => state.items);
  const isPaused = useQueueStore((state) => state.isPaused);
  const setPaused = useQueueStore((state) => state.setPaused);
  const retryFailed = useQueueStore((state) => state.retryFailed);
  const clearSucceeded = useQueueStore((state) => state.clearSucceeded);

  // The queue can grow to hundreds of rows; render a window and grow it as the sentinel
  // scrolls into view so we never mount the whole list at once.
  const [visible, setVisible] = useState(PAGE_SIZE);

  const active = items.filter((item) => item.status === "uploading").length;
  const pending = items.filter((item) => item.status === "queued").length;
  const duplicates = items.filter((item) => item.status === "duplicate").length;
  const failed = items.filter((item) => item.status === "error").length;
  const succeeded = items.filter(
    (item) => item.status === "verified" || item.status === "duplicate",
  ).length;

  const shown = items.slice(0, Math.min(visible, items.length));
  const hasMore = visible < items.length;
  const showMore = () => setVisible((value) => Math.min(value + PAGE_SIZE, items.length));
  const sentinelRef = useSentinel<HTMLLIElement>(showMore, hasMore, shown.length);

  const subtitle = items.length
    ? `${pending} queued · ${active} uploading${duplicates ? ` · ${duplicates} duplicate` : ""}${
        failed ? ` · ${failed} failed` : ""
      }`
    : "No files queued yet";

  return (
    <Card className="flex max-h-[calc(100vh_-_9rem)] flex-col">
      <CardHeader
        title="Upload queue"
        subtitle={subtitle}
        icon={<ServerIcon className="h-4 w-4" />}
      />

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-muted-foreground">
            <ServerIcon className="h-8 w-8 text-border-strong" />
            <p>Files you add appear here with live progress and verification results.</p>
          </div>
        ) : (
          <ul className="space-y-2 p-3">
            {shown.map((item) => (
              <UploadRow key={item.id} item={item} />
            ))}
            {hasMore ? <li ref={sentinelRef} aria-hidden="true" className="h-px" /> : null}
          </ul>
        )}
      </div>

      {items.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2.5">
          <p className="text-xs text-muted-foreground">
            {hasMore
              ? `Showing ${shown.length} of ${items.length} files.`
              : `${items.length} file${items.length === 1 ? "" : "s"}.`}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {hasMore ? (
              <Button variant="secondary" onClick={showMore}>
                Show more
              </Button>
            ) : null}
            <Button
              variant="ghost"
              onClick={() => setPaused(!isPaused)}
              title={isPaused ? "Resume uploads" : "Pause new uploads"}
            >
              {isPaused ? <PlayIcon className="h-4 w-4" /> : <PauseIcon className="h-4 w-4" />}
              <span className="hidden sm:inline">{isPaused ? "Resume" : "Pause"}</span>
            </Button>
            <Button
              variant="ghost"
              onClick={retryFailed}
              disabled={!failed}
              title="Retry every failed upload"
            >
              <RefreshIcon className="h-4 w-4" />
              <span className="hidden sm:inline">
                Retry failed{failed ? ` (${failed})` : ""}
              </span>
            </Button>
            <Button
              variant="ghost"
              onClick={clearSucceeded}
              disabled={!succeeded}
              title="Remove verified files from the queue"
            >
              <TrashIcon className="h-4 w-4" />
              <span className="hidden sm:inline">
                Remove succeeded{succeeded ? ` (${succeeded})` : ""}
              </span>
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
