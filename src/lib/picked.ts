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