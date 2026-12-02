"use client";

import { useRef, useState, type DragEvent } from "react";
import { cn } from "@/lib/cn";
import { FolderIcon, UploadCloudIcon } from "@/components/icons";

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterableIterator<FileSystemFileHandle | IterableDirectoryHandle>;
};

type DirectoryPicker = (options?: {
  id?: string;
  mode?: "read" | "readwrite";
  multiple?: boolean;
}) => Promise<IterableDirectoryHandle>;

function getDirectoryPicker(): DirectoryPicker | null {
  if (typeof window === "undefined") return null;
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
  return typeof picker === "function" ? picker.bind(window) : null;
}

async function collectFromHandle(
  handle: IterableDirectoryHandle,
  out: File[],
): Promise<void> {
  for await (const entry of handle.values()) {
    if (entry.kind === "file") out.push(await entry.getFile());
    else await collectFromHandle(entry, out);
  }
}

const readEntries = (reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> =>
  new Promise((resolve) => {
    const collected: FileSystemEntry[] = [];
    const read = () =>
      reader.readEntries(
        (batch) => {
          if (!batch.length) {
            resolve(collected);
            return;
          }
          collected.push(...batch);
          read();
        },
        () => resolve(collected),
      );
    read();
  });

async function collectFromEntry(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) =>
      (entry as FileSystemFileEntry).file(resolve, () => resolve(null)),
    );
    if (file) out.push(file);
    return;
  }
  if (entry.isDirectory) {
    const entries = await readEntries((entry as FileSystemDirectoryEntry).createReader());
    for (const child of entries) await collectFromEntry(child, out);
  }
}

export function DropZone({
  onFiles,
  disabled = false,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const inactive = disabled || busy;

  const accept = (list: FileList | File[] | null) => {
    const files = list ? Array.from(list) : [];
    if (!disabled && files.length) onFiles(files);
  };

  const open = (ref: typeof fileInputRef) => {
    if (!inactive) ref.current?.click();
  };

  const chooseFolders = async () => {
    if (inactive) return;
    const picker = getDirectoryPicker();
    if (!picker) {
      open(folderInputRef);
      return;
    }
    try {
      const handle = await picker({ id: "dataset-folders", mode: "read", multiple: true });
      setBusy(true);
      const collected: File[] = [];
      await collectFromHandle(handle, collected);
      if (collected.length) onFiles(collected);
    } catch {
      return;
    } finally {
      setBusy(false);
    }
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;

    const items = event.dataTransfer.items;
    const entries: FileSystemEntry[] = [];
    if (items?.length) {
      for (const item of Array.from(items)) {
        if (item.kind !== "file") continue;
        const entry =
          typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null;
        if (entry) entries.push(entry);
      }
    }

    if (entries.length) {
      setBusy(true);
      const collected: File[] = [];
      try {
        for (const entry of entries) await collectFromEntry(entry, collected);
      } finally {
        setBusy(false);
      }
      if (collected.length) onFiles(collected);
      else accept(event.dataTransfer.files);
      return;
    }

    accept(event.dataTransfer.files);
  };

  return (
    <>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-8 text-center transition-colors",
          dragging
            ? "border-accent bg-accent/5"
            : "border-border-strong bg-surface-2/40",
          disabled && "opacity-60",
        )}
      >
        <span
          className={cn(
            "grid h-12 w-12 place-items-center rounded-full border border-border bg-surface transition-colors",
            dragging ? "text-accent" : "text-muted-foreground",
          )}
        >
          <FolderIcon className="h-6 w-6" />
        </span>
        <div className="space-y-1">
          <p className="text-sm font-medium">
            {dragging ? "Drop files to review" : "Drag & drop files, or several folders"}
          </p>
          <p className="text-xs text-muted-foreground">
            Source, product and date are detected automatically (up to 20 MiB per file)
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={inactive}
            onClick={() => open(fileInputRef)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UploadCloudIcon className="h-3.5 w-3.5" />
            Choose files
          </button>
          <button
            type="button"
            disabled={inactive}
            onClick={chooseFolders}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderIcon className="h-3.5 w-3.5" />
            {busy ? "Reading…" : "Choose folders"}
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          accept(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={folderInputRef}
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
