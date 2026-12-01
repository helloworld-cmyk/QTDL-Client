import type { ReactElement } from "react";
import type { QueueStatus } from "@/lib/types";
import { cn } from "@/lib/cn";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  CopyIcon,
  SpinnerIcon,
  XIcon,
} from "@/components/icons";

const CONFIG: Record<
  QueueStatus,
  { label: string; tone: string; Icon: (props: { className?: string }) => ReactElement }
> = {
  queued: {
    label: "Queued",
    tone: "border-border bg-muted/50 text-muted-foreground",
    Icon: ClockIcon,
  },
  uploading: {
    label: "Uploading",
    tone: "border-info/30 bg-info/10 text-info",
    Icon: SpinnerIcon,
  },
  verified: {
    label: "Verified",
    tone: "border-accent/30 bg-accent/10 text-accent",
    Icon: CheckCircleIcon,
  },
  duplicate: {
    label: "Duplicate",
    tone: "border-warning/30 bg-warning/10 text-warning",
    Icon: CopyIcon,
  },
  error: {
    label: "Failed",
    tone: "border-danger/30 bg-danger/10 text-danger",
    Icon: AlertTriangleIcon,
  },
  cancelled: {
    label: "Cancelled",
    tone: "border-border bg-muted/40 text-muted-foreground",
    Icon: XIcon,
  },
};

export function StatusChip({ status }: { status: QueueStatus }) {
  const { label, tone, Icon } = CONFIG[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        tone,
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}