"use client";

import { useMemo, useState } from "react";
import { SOURCES, type Source } from "@/lib/types";
import { useQueueStore } from "@/store/queue";
import { useSettingsStore } from "@/store/settings";
import { useSentinel } from "@/hooks/useSentinel";
import { formatBytes, todayIso } from "@/lib/format";
import { detectFile, isIsoDate, type FileDetection } from "@/lib/detect";
import { cn } from "@/lib/cn";
import { Button, Card, CardHeader, IconButton } from "@/components/ui";
import { DropZone } from "@/components/DropZone";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  FileTextIcon,
  InfoIcon,
  TrashIcon,
  UploadCloudIcon,
  XIcon,
} from "@/components/icons";

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const PAGE_SIZE = 40;

const rowInputClass =
  "rounded-lg border border-border bg-surface px-2 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

type ReviewStatus = "ready" | "needs-source" | "needs-date" | "blocked";

interface ReviewFile extends FileDetection {
  id: string;
  file: File;
  sizeError?: string;
}

let sequence = 0;
const makeId = () => `r_${Date.now().toString(36)}_${(sequence++).toString(36)}`;

function statusOf(item: ReviewFile): ReviewStatus {
  if (item.sizeError) return "blocked";
  if (!item.source) return "needs-source";
  if (!isIsoDate(item.sourceDate)) return "needs-date";
  return "ready";
}

function StatusPill({ status }: { status: ReviewStatus }) {
  const config: Record<ReviewStatus, { label: string; tone: string; Icon: typeof CheckCircleIcon }> = {
    ready: {
      label: "Ready",
      tone: "border-accent/30 bg-accent/10 text-accent",
      Icon: CheckCircleIcon,
    },
    "needs-source": {
      label: "Pick source",
      tone: "border-warning/30 bg-warning/10 text-warning",
      Icon: AlertTriangleIcon,
    },
    "needs-date": {
      label: "Set date",
      tone: "border-warning/30 bg-warning/10 text-warning",
      Icon: AlertTriangleIcon,
    },
    blocked: {
      label: "Too large",
      tone: "border-danger/30 bg-danger/10 text-danger",
      Icon: AlertTriangleIcon,
    },
  };
  const { label, tone, Icon } = config[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium",
        tone,
      )}
    >
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

export function UploaderCard() {
  const enqueue = useQueueStore((state) => state.enqueue);
  const fallbackSource = useSettingsStore((state) => state.defaultSource);

  const [files, setFiles] = useState<ReviewFile[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [visible, setVisible] = useState(PAGE_SIZE);

  const ready = files.filter((item) => statusOf(item) === "ready");
  const needsSource = files.filter((item) => statusOf(item) === "needs-source").length;
  const needsDate = files.filter((item) => statusOf(item) === "needs-date").length;
  const blocked = files.filter((item) => statusOf(item) === "blocked").length;
  const problems = files.length - ready.length;
  const canUpload = files.length > 0 && problems === 0;

  const shown = files.slice(0, Math.min(visible, files.length));
  const hasMore = visible < files.length;
  const sentinelRef = useSentinel<HTMLLIElement>(
    () => setVisible((value) => Math.min(value + PAGE_SIZE, files.length)),
    hasMore,
    shown.length,
  );

  const groups = useMemo(() => {
    const map = new Map<Source, { count: number; bytes: number; dates: string[] }>();
    for (const item of files) {
      if (!item.source) continue;
      const group = map.get(item.source) ?? { count: 0, bytes: 0, dates: [] };
      group.count += 1;
      group.bytes += item.file.size;
      if (isIsoDate(item.sourceDate)) group.dates.push(item.sourceDate);
      map.set(item.source, group);
    }
    return Array.from(map.entries()).map(([source, group]) => {
      const sorted = [...group.dates].sort();
      return {
        source,
        count: group.count,
        bytes: group.bytes,
        from: sorted[0] ?? "",
        to: sorted[sorted.length - 1] ?? "",
      };
    });
  }, [files]);

  const addFiles = async (incoming: File[]) => {
    if (!incoming.length) return;
    const fallback = useSettingsStore.getState().defaultSource;
    const prepared: ReviewFile[] = [];
    for (const file of incoming) {
      const detection = await detectFile(file, fallback);
      let sizeError: string | undefined;
      if (file.size === 0) sizeError = "Empty file";
      else if (file.size > MAX_FILE_SIZE) sizeError = `${formatBytes(file.size)} exceeds 20 MiB`;

      prepared.push({ ...detection, id: makeId(), file, sizeError });
    }

    setFiles((previous) => {
      const seen = new Set(
        previous.map((item) => `${item.file.name}:${item.file.size}:${item.file.lastModified}`),
      );
      const next = [...previous];
      for (const item of prepared) {
        const fingerprint = `${item.file.name}:${item.file.size}:${item.file.lastModified}`;
        if (seen.has(fingerprint)) continue;
        seen.add(fingerprint);
        next.push(item);
      }
      return next;
    });
    setVisible(PAGE_SIZE);
  };

  const patch = (id: string, changes: Partial<FileDetection>) =>
    setFiles((previous) =>
      previous.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );

  const removeFile = (id: string) =>
    setFiles((previous) => previous.filter((item) => item.id !== id));

  const clearAll = () => setFiles([]);

  const applyFallbackSource = () => {
    if (!fallbackSource) return;
    setFiles((previous) =>
      previous.map((item) =>
        item.source ? item : { ...item, source: fallbackSource, confidence: "partial" },
      ),
    );
  };

  const fillMissingDates = () =>
    setFiles((previous) =>
      previous.map((item) =>
        isIsoDate(item.sourceDate) ? item : { ...item, sourceDate: todayIso() },
      ),
    );

  const uploadAll = () => {
    if (!canUpload) return;
    enqueue(
      ready.map((item) => ({
        file: item.file,
        source: item.source as Source,
        sourceDate: item.sourceDate,
        datasetKey: item.datasetKey,
        product: item.product,
        hour: item.hour,
      })),
    );
    setFiles([]);
    setConfirming(false);
  };

  const subtitle = files.length
    ? `${files.length} file${files.length === 1 ? "" : "s"} · ${ready.length} ready${
        problems ? ` · ${problems} need attention` : ""
      }`
    : "Source, product and date are detected automatically — NLDAS/USDM from the filename, NOAA from the latest row, USGS from its crawl metadata";

  return (
    <Card className="flex max-h-[calc(100vh_-_9rem)] flex-col">
      <CardHeader
        title="Upload datasets"
        subtitle={subtitle}
        icon={<UploadCloudIcon className="h-4 w-4" />}
        actions={
          files.length ? (
            <Button variant="ghost" onClick={clearAll} title="Remove every file from the review list">
              <TrashIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Clear all</span>
            </Button>
          ) : null
        }
      />

      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
        <DropZone onFiles={addFiles} />

        {files.length === 0 ? (
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Files are reviewed before upload — nothing is sent until you confirm. The server files
              each upload under{" "}
              <span className="font-mono">source/product/date/hour</span> using the values shown.
            </span>
          </p>
        ) : (
          <>
            {problems > 0 ? (
              <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="flex-1">
                  {needsSource > 0 ? `${needsSource} need a source. ` : ""}
                  {needsDate > 0 ? `${needsDate} need a date. ` : ""}
                  {blocked > 0 ? `${blocked} exceed the 20 MiB limit. ` : ""}
                  Fix or remove the flagged rows before uploading.
                </span>
                {needsSource > 0 && fallbackSource ? (
                  <Button variant="secondary" onClick={applyFallbackSource}>
                    Use fallback “{fallbackSource}”
                  </Button>
                ) : null}
                {needsDate > 0 ? (
                  <Button variant="secondary" onClick={fillMissingDates}>
                    Set dates to today
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <ul className="space-y-1.5">
                {shown.map((item) => {
                  const status = statusOf(item);
                  return (
                    <li
                      key={item.id}
                      className="rounded-lg border border-border bg-surface-2/50 px-2.5 py-2"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          <FileTextIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium" title={item.file.name}>
                              {item.file.name}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {formatBytes(item.file.size)} · {item.note}
                            </p>
                            {item.sizeError ? (
                              <p className="text-xs text-danger">{item.sizeError}</p>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          {item.product ? (
                            <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-accent">
                              {item.product.toUpperCase()}
                            </span>
                          ) : null}
                          {item.hour ? (
                            <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] font-mono text-muted-foreground">
                              {item.hour}:00Z
                            </span>
                          ) : null}

                          <select
                            aria-label={`Source for ${item.file.name}`}
                            className={cn(rowInputClass, "w-24")}
                            value={item.source}
                            onChange={(event) => {
                              const value = event.target.value as Source | "";
                              patch(item.id, {
                                source: value,
                                product: value === "nldas" ? item.product : null,
                                hour: value === "nldas" ? item.hour : null,
                              });
                            }}
                          >
                            <option value="" disabled>
                              Source...
                            </option>
                            {SOURCES.map((value) => (
                              <option key={value} value={value}>
                                {value.toUpperCase()}
                              </option>
                            ))}
                          </select>

                          <input
                            type="date"
                            aria-label={`Date for ${item.file.name}`}
                            className={cn(rowInputClass, "w-[8.5rem]")}
                            value={item.sourceDate}
                            onChange={(event) => patch(item.id, { sourceDate: event.target.value })}
                          />

                          <StatusPill status={status} />

                          <IconButton
                            label={`Remove ${item.file.name}`}
                            onClick={() => removeFile(item.id)}
                          >
                            <XIcon className="h-4 w-4" />
                          </IconButton>
                        </div>
                      </div>
                    </li>
                  );
                })}
                {hasMore ? <li ref={sentinelRef} aria-hidden="true" className="h-px" /> : null}
              </ul>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p className="text-xs text-muted-foreground">
                {hasMore ? `Showing ${shown.length} of ${files.length} · ` : ""}
                {ready.length} ready to upload
              </p>
              <div className="flex items-center gap-2">
                {hasMore ? (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setVisible((value) => Math.min(value + PAGE_SIZE, files.length))
                    }
                  >
                    Show more
                  </Button>
                ) : null}
                <Button
                  variant="primary"
                  onClick={() => setConfirming(true)}
                  disabled={!canUpload}
                  title={canUpload ? "Review and confirm" : "Fix or remove files first"}
                >
                  <UploadCloudIcon className="h-4 w-4" />
                  Upload {ready.length} file{ready.length === 1 ? "" : "s"}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {confirming ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm upload"
          onClick={() => setConfirming(false)}
        >
          <div
            className="w-full max-w-md rounded-t-2xl border border-border bg-surface shadow-2xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold">Confirm upload</h2>
              <button
                type="button"
                aria-label="Cancel upload"
                onClick={() => setConfirming(false)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4 text-sm">
              <p className="flex items-start gap-1.5 text-muted-foreground">
                <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <span>
                  You are about to send{" "}
                  <span className="font-medium text-foreground">
                    {ready.length} file{ready.length === 1 ? "" : "s"}
                  </span>{" "}
                  to{" "}
                  <span className="font-medium text-foreground">
                    {groups.length} data source{groups.length === 1 ? "" : "s"}
                  </span>
                  . Each file keeps its own source and observation date.
                </span>
              </p>

              <ul className="space-y-1.5">
                {groups.map((group) => (
                  <li
                    key={group.source}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-medium text-foreground">{group.source}</p>
                      <p className="truncate text-muted-foreground">
                        {group.from && group.to
                          ? group.from === group.to
                            ? group.from
                            : `${group.from} → ${group.to}`
                          : "no date set"}
                      </p>
                    </div>
                    <span className="shrink-0 text-right text-muted-foreground">
                      {group.count} file{group.count === 1 ? "" : "s"}
                      <br />
                      {formatBytes(group.bytes)}
                    </span>
                  </li>
                ))}
              </ul>

              <p className="text-xs text-muted-foreground">
                Dataset keys fall back to each filename; the server derives{" "}
                <span className="font-mono">product</span>/
                <span className="font-mono">observation_time</span> from the filename. NOAA dates
                come from the latest row of each file, and USGS dates from its crawl metadata.
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <Button onClick={() => setConfirming(false)}>Cancel</Button>
              <Button variant="primary" onClick={uploadAll}>
                Confirm upload
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}