"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { FolderIcon } from "@/components/icons";

export function DropZone({
  onFiles,
  disabled = false,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  const accept = (list: FileList | null) => {
    if (!disabled && list && list.length) onFiles(Array.from(list));
  };

  return (
    <>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label="Choose a folder to add all of its files to the upload queue"
        onClick={openPicker}
        onKeyDown={(event) => {
          if ((event.key === "Enter" || event.key === " ") && !disabled) {
            event.preventDefault();
            openPicker();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          accept(event.dataTransfer.files);
        }}
        className={cn(
          "group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-9 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          dragging
            ? "border-accent bg-accent/5"
            : "border-border-strong bg-surface-2/40 hover:border-accent/60 hover:bg-surface-2/70",
          disabled && "cursor-not-allowed opacity-60",
        )}
      >
        <span
          className={cn(
            "grid h-12 w-12 place-items-center rounded-full border border-border bg-surface transition-colors",
            dragging ? "text-accent" : "text-muted-foreground group-hover:text-accent",
          )}
        >
          <FolderIcon className="h-6 w-6" />
        </span>
        <div className="space-y-1">
          <p className="text-sm font-medium">
            {dragging ? "Drop files to queue" : "Drag & drop files, or choose a folder"}
          </p>
          <p className="text-xs text-muted-foreground">
            pick a <span className="font-medium text-accent">folder</span> — every file inside is
            queued (up to 20 MiB each)
          </p>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        webkitdirectory=""
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          accept(event.target.files);
          event.target.value = "";
        }}
      />
    </>
  );
}