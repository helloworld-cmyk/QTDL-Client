"use client";

import { useState } from "react";
import { SOURCES } from "@/lib/types";
import { useQueueStore } from "@/store/queue";
import { useSettingsStore, type SourceSelection } from "@/store/settings";
import { formatBytes, todayIso } from "@/lib/format";
import { Button, Card, CardHeader, inputClass, labelClass } from "@/components/ui";
import { DropZone } from "@/components/DropZone";
import {
  AlertTriangleIcon,
  InfoIcon,
  UploadCloudIcon,
  XIcon,
} from "@/components/icons";

const MAX_FILE_SIZE = 20 * 1024 * 1024;

export function UploaderCard() {
  const enqueue = useQueueStore((state) => state.enqueue);

  const [source, setSource] = useState<SourceSelection>(
    () => useSettingsStore.getState().defaultSource,
  );
  const [sourceDate, setSourceDate] = useState<string>(() => todayIso());
  const [datasetKey, setDatasetKey] = useState<string>(
    () => useSettingsStore.getState().defaultDatasetKey,
  );
  const [rejected, setRejected] = useState<string[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const [confirming, setConfirming] = useState(false);

  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(sourceDate);
  const sourceValid = source !== "";
  const inputsValid = dateValid && sourceValid;

  const closeConfirm = () => {
    setConfirming(false);
    setPending([]);
  };

  const handleFiles = (files: File[]) => {
    const accepted: File[] = [];
    const skipped: string[] = [];

    for (const file of files) {
      if (file.size === 0) {
        skipped.push(`${file.name} — empty file`);
      } else if (file.size > MAX_FILE_SIZE) {
        skipped.push(`${file.name} — ${formatBytes(file.size)} exceeds 20 MiB`);
      } else {
        accepted.push(file);
      }
    }

    setRejected(skipped);
    if (accepted.length) {
      setPending(accepted);
      setConfirming(true);
    }
  };

  const confirmUpload = () => {
    if (!pending.length || !source) return;
    enqueue(pending, { source, sourceDate, datasetKey });
    closeConfirm();
  };

  return (
    <Card>
      <CardHeader
        title="Upload datasets"
        subtitle="Validated, deduplicated by SHA-256, stored in the Bronze lake"
        icon={<UploadCloudIcon className="h-4 w-4" />}
      />
      <div className="space-y-4 p-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="upload-source">
              Source
            </label>
            <select
              id="upload-source"
              className={inputClass}
              value={source}
              onChange={(event) =>
                setSource(event.target.value as SourceSelection)
              }
              aria-invalid={!sourceValid}
            >
              <option value="" disabled>
                Select a source…
              </option>
              {SOURCES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="upload-date">
              Source date
            </label>
            <input
              id="upload-date"
              type="date"
              className={inputClass}
              value={sourceDate}
              onChange={(event) => setSourceDate(event.target.value)}
              aria-invalid={!dateValid}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="upload-dataset-key">
              Dataset key (optional)
            </label>
            <input
              id="upload-dataset-key"
              className={inputClass}
              value={datasetKey}
              placeholder="defaults to filename"
              onChange={(event) => setDatasetKey(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>

        {!inputsValid ? (
          <p className="flex items-center gap-1.5 text-xs text-warning">
            <AlertTriangleIcon className="h-3.5 w-3.5" />
            {!sourceValid
              ? "Choose a source before adding files."
              : "Choose a valid source date before adding files."}
          </p>
        ) : null}

        <DropZone onFiles={handleFiles} disabled={!inputsValid} />

        {rejected.length > 0 ? (
          <ul className="space-y-1 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {rejected.map((message) => (
              <li key={message} className="flex items-center gap-1.5">
                <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                {message}
              </li>
            ))}
          </ul>
        ) : null}

        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            After you confirm, files run up to your configured concurrency. Each file is sent to{" "}
            <span className="font-mono">POST /upload</span> and verified independently.
          </span>
        </p>
      </div>

      {confirming ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm upload"
          onClick={closeConfirm}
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
                onClick={closeConfirm}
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
                    {pending.length} file{pending.length === 1 ? "" : "s"}
                  </span>{" "}
                  to the{" "}
                  <span className="font-mono text-foreground">{source}</span> data source. Are you
                  sure you want to send to this data source?
                </span>
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Source</dt>
                <dd className="font-mono">{source}</dd>
                <dt className="text-muted-foreground">Source date</dt>
                <dd className="font-mono">{sourceDate}</dd>
                <dt className="text-muted-foreground">Dataset key</dt>
                <dd className="font-mono">
                  {datasetKey.trim() || "(from filename)"}
                </dd>
              </dl>
            </div>

            <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
              <Button onClick={closeConfirm}>Cancel</Button>
              <Button variant="primary" onClick={confirmUpload}>
                Confirm upload
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}