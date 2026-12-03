"use client";

import { useEffect } from "react";
import { SOURCES } from "@/lib/types";
import { useSettingsStore, type SourceSelection } from "@/store/settings";
import { Button, inputClass, labelClass } from "@/components/ui";
import { InfoIcon, LockIcon, XIcon } from "@/components/icons";

export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    baseUrl,
    apiKey,
    defaultSource,
    concurrency,
    setBaseUrl,
    setApiKey,
    setDefaultSource,
    setConcurrency,
  } = useSettingsStore();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Connection settings"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl border border-border bg-surface shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold">Connection & defaults</h2>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div>
            <label className={labelClass} htmlFor="settings-base-url">
              Server base URL
            </label>
            <input
              id="settings-base-url"
              className={inputClass}
              value={baseUrl}
              placeholder="Leave empty to use the built-in proxy (same origin)"
              onChange={(event) => setBaseUrl(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-muted-foreground">
              <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Requests to the collector API are proxied to the Data LakeHouse server.
            </p>
          </div>

          <div>
            <label className={labelClass} htmlFor="settings-api-key">
              Collector API key
            </label>
            <input
              id="settings-api-key"
              className={inputClass}
              type="password"
              value={apiKey}
              placeholder="key_id.secret"
              onChange={(event) => setApiKey(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-muted-foreground">
              <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Sent as the <span className="font-mono">X-API-Key</span> header. Kept in memory
                only — never written to disk.
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass} htmlFor="settings-source">
                Fallback source
              </label>
              <select
                id="settings-source"
                className={inputClass}
                value={defaultSource}
                onChange={(event) =>
                  setDefaultSource(event.target.value as SourceSelection)
                }
              >
                <option value="">None — flag undetected files</option>
                {SOURCES.map((source) => (
                  <option key={source} value={source}>
                    {source}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Used only when a filename cannot be recognised; recognised files always win.
              </p>
            </div>
            <div>
              <label className={labelClass} htmlFor="settings-concurrency">
                Concurrent uploads
              </label>
              <input
                id="settings-concurrency"
                className={inputClass}
                type="number"
                min={1}
                max={100}
                value={concurrency}
                onChange={(event) => setConcurrency(Number(event.target.value))}
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Dataset keys are taken from each filename. The server derives the NLDAS{" "}
            <span className="font-mono">product</span> and observation time from the filename, so no
            extra fields are sent.
          </p>
        </div>

        <div className="flex justify-end border-t border-border px-5 py-3.5">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}