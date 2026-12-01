"use client";

import { SlidersIcon, ServerIcon } from "@/components/icons";
import { ConnectionBadge } from "@/components/ConnectionBadge";
import { Button } from "@/components/ui";

export function AppHeader({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-surface text-accent">
            <ServerIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold tracking-tight">
              Climate Ingestion Console
            </p>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">
              Data LakeHouse · Bronze ingestion
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ConnectionBadge />
          <Button variant="secondary" onClick={onOpenSettings}>
            <SlidersIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Settings</span>
          </Button>
        </div>
      </div>
    </header>
  );
}