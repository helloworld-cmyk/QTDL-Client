"use client";

import { useState } from "react";
import { SOURCES, type Source } from "@/lib/types";
import { useQueueStore } from "@/store/queue";
import { useSettingsStore } from "@/store/settings";
import { formatBytes, todayIso } from "@/lib/format";
import { Card, CardHeader, inputClass, labelClass } from "@/components/ui";
import { DropZone } from "@/components/DropZone";
import { AlertTriangleIcon, InfoIcon, UploadCloudIcon } from "@/components/icons";

const MAX_FILE_SIZE = 20 * 1024 * 1024;

export function UploaderCard() {
  const enqueue = useQueueStore((state) => state.enqueue);

  const [source, setSource] = useState<Source>(
    () => useSettingsStore.getState().defaultSource,
  );
  const [sourceDate, setSourceDate] = useState<string>(() => todayIso());
  const [datasetKey, setDatasetKey] = useState<string>(
    () => useSettingsStore.getState().defaultDatasetKey,
  );
  const [rejected, setRejected] = useState<string[]>([]);

  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(sourceDate);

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
      enqueue(accepted, { source, sourceDate, datasetKey });
    }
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
              onChange={(event) => setSource(event.target.value as Source)}
            >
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

        {!dateValid ? (
          <p className="flex items-center gap-1.5 text-xs text-warning">
            <AlertTriangleIcon className="h-3.5 w-3.5" />
            Choose a valid source date before adding files.
          </p>
        ) : null}

        <DropZone onFiles={handleFiles} disabled={!dateValid} />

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
            Uploads start automatically and run up to your configured concurrency. Each file is
            sent to <span className="font-mono">POST /upload</span> and verified independently.
          </span>
        </p>
      </div>
    </Card>
  );
}