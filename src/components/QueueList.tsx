"use client";

import { useQueueStore } from "@/store/queue";
import { UploadRow } from "@/components/UploadRow";
import { Button, Card, CardHeader } from "@/components/ui";
import { PauseIcon, PlayIcon, ServerIcon, TrashIcon } from "@/components/icons";

export function QueueList() {
  const items = useQueueStore((state) => state.items);
  const isPaused = useQueueStore((state) => state.isPaused);
  const setPaused = useQueueStore((state) => state.setPaused);
  const clearFinished = useQueueStore((state) => state.clearFinished);

  const active = items.filter((item) => item.status === "uploading").length;
  const pending = items.filter((item) => item.status === "queued").length;
  const duplicates = items.filter((item) => item.status === "duplicate").length;
  const hasFinished = items.some((item) =>
    ["verified", "duplicate", "error", "cancelled"].includes(item.status),
  );

  const subtitle = items.length
    ? `${pending} queued · ${active} uploading${duplicates ? ` · ${duplicates} duplicate` : ""}`
    : "No files queued yet";

  return (
    <Card>
      <CardHeader
        title="Upload queue"
        subtitle={subtitle}
        icon={<ServerIcon className="h-4 w-4" />}
        actions={
          items.length ? (
            <>
              <Button
                variant="ghost"
                onClick={() => setPaused(!isPaused)}
                title={isPaused ? "Resume uploads" : "Pause new uploads"}
              >
                {isPaused ? <PlayIcon className="h-4 w-4" /> : <PauseIcon className="h-4 w-4" />}
                <span className="hidden sm:inline">{isPaused ? "Resume" : "Pause"}</span>
              </Button>
              <Button variant="ghost" onClick={clearFinished} disabled={!hasFinished}>
                <TrashIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Clear done</span>
              </Button>
            </>
          ) : null
        }
      />

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-muted-foreground">
          <ServerIcon className="h-8 w-8 text-border-strong" />
          <p>Files you add appear here with live progress and verification results.</p>
        </div>
      ) : (
        <ul className="space-y-2 p-3">
          {items.map((item) => (
            <UploadRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </Card>
  );
}