/** A chosen file together with its path relative to the picked workspace root. */
export interface PickedFile {
  file: File;
  /** Relative path using "/" separators (e.g. "grid_huc_inputs/grid.csv"). */
  path: string;
}

/** Total byte size of a picked set. */
export function pickedBytes(items: PickedFile[]): number {
  return items.reduce((sum, item) => sum + item.file.size, 0);
}

/** OS junk files (e.g. macOS `.DS_Store`) that must never be uploaded. */
export function isIgnoredName(name: string): boolean {
  const base = name.split("/").pop() ?? name;
  const lower = base.toLowerCase();
  return lower === ".ds_store" || lower === "thumbs.db" || lower === "desktop.ini";
}

/** Drop picked entries whose name is an OS junk file. */
export function excludeIgnored(items: PickedFile[]): PickedFile[] {
  return items.filter((item) => !isIgnoredName(item.path));
}