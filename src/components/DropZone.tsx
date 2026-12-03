"use client";

import { useRef, useState, type DragEvent } from "react";
import { cn } from "@/lib/cn";
import { excludeIgnored, isIgnoredName, type PickedFile } from "@/lib/picked";
import { FolderIcon, UploadCloudIcon } from "@/components/icons";

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterableIterator<FileSystemFileHandle | IterableDirectoryHandle>;
};

// The File System Access API returns exactly one directory per call:
// `multiple` is not part of DirectoryPickerOptions (the spec hardcodes it to
// false), so asking for several folders means prompting again, not one dialog.
type DirectoryPicker = (options?: {
  id?: string;
  mode?: "read" | "readwrite";
  startIn?: string;
}) => Promise<IterableDirectoryHandle>;

function getDirectoryPicker(): DirectoryPicker | null {
  if (typeof window === "undefined") return null;
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
  return typeof picker === "function" ? picker.bind(window) : null;
}

async function collectFromHandle(
  handle: IterableDirectoryHandle,
  out: PickedFile[],
  prefix = "",
): Promise<void> {
  for await (const entry of handle.values()) {
    if (isIgnoredName(entry.name)) continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "file") out.push({ file: await entry.getFile(), path });
    else await collectFromHandle(entry, out, path);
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

/** Collect one entry below `prefix` (the path already stripped of the picked root name). */
async function collectFromEntry(
  entry: FileSystemEntry,
  out: PickedFile[],
  prefix: string,
): Promise<void> {
  if (isIgnoredName(entry.name)) return;
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) =>
      (entry as FileSystemFileEntry).file(resolve, () => resolve(null)),
    );
    if (file) out.push({ file, path });
    return;
  }
  if (entry.isDirectory) {
    const entries = await readEntries((entry as FileSystemDirectoryEntry).createReader());
    for (const child of entries) await collectFromEntry(child, out, path);
  }
}

/** Collect a dropped top-level entry, stripping its own folder name from the path. */
async function collectTopLevel(entry: FileSystemEntry, out: PickedFile[]): Promise<void> {
  if (entry.isFile) {
    await collectFromEntry(entry, out, "");
    return;
  }
  if (entry.isDirectory) {
    const entries = await readEntries((entry as FileSystemDirectoryEntry).createReader());
    for (const child of entries) await collectFromEntry(child, out, "");
  }
}

/** `webkitRelativePath` minus the picked root folder, so paths are workspace-relative. */
function webkitPath(file: File): string {
  const relative = file.webkitRelativePath;
  if (!relative) return file.name;
  const parts = relative.split("/").filter(Boolean);
  return parts.length > 1 ? parts.slice(1).join("/") : relative;
}

export function DropZone({
  onFiles,
  disabled = false,
}: {
  onFiles: (files: PickedFile[]) => void;
  disabled?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [foldersAdded, setFoldersAdded] = useState(0);
  const inactive = disabled || busy;

  const accept = (list: FileList | File[] | null) => {
    const files = list ? Array.from(list) : [];
    if (disabled || !files.length) return;
    const picked = excludeIgnored(files.map((file) => ({ file, path: webkitPath(file) })));
    if (picked.length) onFiles(picked);
  };

  const open = (ref: typeof fileInputRef) => {
    if (!inactive) ref.current?.click();
  };

  const addFolder = async () => {
    if (inactive) return;
    const picker = getDirectoryPicker();
    if (!picker) {
      open(folderInputRef);
      return;
    }
    try {
      const handle = await picker({ id: "dataset-folders", mode: "read" });
      setBusy(true);
      const collected: PickedFile[] = [];
      await collectFromHandle(handle, collected);
      if (collected.length) {
        onFiles(collected);
        setFoldersAdded((count) => count + 1);
      }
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
      const collected: PickedFile[] = [];
      try {
        for (const entry of entries) await collectTopLevel(entry, collected);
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
            {dragging ? "Drop files to review" : "Drag & drop files, or several folders at once"}
          </p>
          <p className="text-xs text-muted-foreground">
            {foldersAdded > 0
              ? `${foldersAdded} folder${foldersAdded === 1 ? "" : "s"} added — pick another, or drag more in.`
              : "Or pick folders one at a time; each pick is added. A folder includes its subfolders."}{" "}
            Source, product and date are detected automatically (up to 20 MiB per file).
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
            onClick={addFolder}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderIcon className="h-3.5 w-3.5" />
            {busy ? "Reading..." : foldersAdded > 0 ? "Add another folder" : "Choose folder"}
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
          const picked = event.target.files;
          if (picked?.length) setFoldersAdded((count) => count + 1);
          accept(picked);
          event.target.value = "";
        }}
      />
    </>
  );
}
