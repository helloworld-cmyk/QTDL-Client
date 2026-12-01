"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useQueueStore } from "@/store/queue";
import { AlertTriangleIcon, CheckCircleIcon, ClockIcon, ServerIcon } from "@/components/icons";

function StatCard({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface/70 px-4 py-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <span className={cn("grid h-7 w-7 place-items-center rounded-lg bg-surface-2", tone)}>
          {icon}
        </span>
      </div>
      <p className="tabular mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}

export function StatCards() {
  const items = useQueueStore((state) => state.items);

  let queued = 0;
  let uploading = 0;
  let verified = 0;
  let failed = 0;
  for (const item of items) {
    if (item.status === "queued") queued += 1;
    else if (item.status === "uploading") uploading += 1;
    else if (item.status === "verified" || item.status === "duplicate") verified += 1;
    else if (item.status === "error") failed += 1;
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <StatCard
        label="Queued"
        value={queued}
        tone="text-muted-foreground"
        icon={<ClockIcon className="h-4 w-4" />}
      />
      <StatCard
        label="Uploading"
        value={uploading}
        tone="text-info"
        icon={<ServerIcon className="h-4 w-4" />}
      />
      <StatCard
        label="Verified"
        value={verified}
        tone="text-accent"
        icon={<CheckCircleIcon className="h-4 w-4" />}
      />
      <StatCard
        label="Failed"
        value={failed}
        tone="text-danger"
        icon={<AlertTriangleIcon className="h-4 w-4" />}
      />
    </div>
  );
}