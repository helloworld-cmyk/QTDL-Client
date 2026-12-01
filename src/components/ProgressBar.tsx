import { cn } from "@/lib/cn";

export function ProgressBar({
  value,
  tone = "bg-info",
  label,
}: {
  value: number;
  tone?: string;
  label?: string;
}) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-300 ease-out", tone)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}