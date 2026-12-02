"use client";

import { useState } from "react";
import type { QueueItem } from "@/lib/types";
import { useQueueStore } from "@/store/queue";
import { cn } from "@/lib/cn";
import { formatBytes, formatDateTime, shortHash } from "@/lib/format";
import { StatusChip } from "@/components/StatusChip";
import { ProgressBar } from "@/components/ProgressBar";
import { IconButton } from "@/components/ui";
import {
  ChevronDownIcon,
  FileTextIcon,
  RefreshIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons";

const PROGRESS_TONE: Record<QueueItem["status"], string> = {
  queued: "bg-border-strong",
  uploading: "bg-info",
  verified: "bg-accent",
  duplicate: "bg-warning",
  error: "bg-danger",
  cancelled: "bg-border-strong",
};

function Detail({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={cn("truncate text-xs text-foreground", mono && "font-mono")} title={value}>
        {value}
      </dd>
    </div>
  );
}

export function UploadRow({ item }: { item: QueueItem }) {
  const cancel = useQueueStore((state) => state.cancel);
  const retry = useQueueStore((state) => state.retry);
  const remove = useQueueStore((state) => state.remove);
  const [expanded, setExpanded] = useState(false);

  const meta = item.response?.metadata ?? null;
  const isActive = item.status === "uploading" || item.status === "queued";
  const canRetry = item.status === "error" || item.status === "cancelled";

  return (
    <li className="rounded-lg border border-border bg-surface-2/50 p-3">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-surface",
            isActive ? "text-info" : "text-muted-foreground",
          )}
        >
          <FileTextIcon className="h-5 w-5" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="max-w-full truncate text-sm font-medium">{item.file.name}</p>
            <StatusChip status={item.status} />
          </div>

          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            <span className="font-mono">{item.source}</span> · {item.sourceDate}
            {item.product ? ` · ${item.product.toUpperCase()}` : ""}
            {item.hour ? ` · ${item.hour}:00Z` : ""} ·{" "}
            <span className="font-mono">{item.datasetKey || "auto key"}</span> ·{" "}
            {formatBytes(item.file.size)}
          </p>

          {isActive ? (
            <div className="mt-2 flex items-center gap-2">
              <ProgressBar
                value={item.status === "uploading" ? item.progress : 0}
                tone={PROGRESS_TONE[item.status]}
                label={`Upload progress for ${item.file.name}`}
              />
              <span className="tabular w-9 shrink-0 text-right text-xs text-muted-foreground">
                {item.status === "uploading" ? `${item.progress}%` : "wait"}
              </span>
            </div>
          ) : null}

          {item.error ? (
            <p className="mt-2 text-xs text-danger">
              {item.error}
              {item.httpStatus ? ` (HTTP ${item.httpStatus})` : ""}
            </p>
          ) : null}

          {meta && !isActive ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="font-mono text-foreground">{meta.file_id}</span>
              <span>rev {meta.revision}</span>
              <span className="font-mono">{shortHash(meta.sha256)}</span>
              {!meta.is_current ? <span className="text-warning">not current</span> : null}
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1 text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Details
                <ChevronDownIcon
                  className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")}
                />
              </button>
            </div>
          ) : null}

          {expanded && meta ? (
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-border bg-surface/60 p-3 sm:grid-cols-3">
              <Detail label="file_id" value={meta.file_id} mono />
              <Detail label="client_id" value={meta.client_id} mono />
              <Detail label="revision" value={String(meta.revision)} />
              <Detail label="sha256" value={meta.sha256} mono />
              <Detail label="received_at" value={formatDateTime(meta.received_at)} />
              <Detail label="status" value={meta.status} />
              <Detail label="previous_file_id" value={meta.previous_file_id ?? "—"} mono />
              <Detail label="stored_path" value={meta.stored_path} mono />
              {meta.s3_object_key ? (
                <Detail label="s3_object_key" value={meta.s3_object_key} mono />
              ) : null}
            </dl>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isActive ? (
            <IconButton label={`Cancel ${item.file.name}`} onClick={() => cancel(item.id)}>
              <XIcon className="h-4 w-4" />
            </IconButton>
          ) : (
            <IconButton
              label={`Remove ${item.file.name} from queue`}
              onClick={() => remove(item.id)}
            >
              <TrashIcon className="h-4 w-4" />
            </IconButton>
          )}
          {canRetry ? (
            <IconButton label={`Retry ${item.file.name}`} onClick={() => retry(item.id)}>
              <RefreshIcon className="h-4 w-4" />
            </IconButton>
          ) : null}
        </div>
      </div>
    </li>
  );
}