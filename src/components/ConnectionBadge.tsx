"use client";

import { cn } from "@/lib/cn";
import { useHealth } from "@/hooks/useHealth";

export function ConnectionBadge() {
  const { data, isLoading } = useHealth();

  const state = isLoading ? "checking" : data?.ok ? "ready" : "down";
  const label =
    state === "checking"
      ? "Checking…"
      : state === "ready"
        ? "Server ready"
        : data?.status === "unreachable"
          ? "Unreachable"
          : "Unavailable";
  const dot =
    state === "checking" ? "bg-muted-foreground" : state === "ready" ? "bg-accent" : "bg-danger";

  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground"
      title={data?.detail ?? "Server readiness (/readyz)"}
    >
      <span
        className={cn(
          "h-2 w-2 rounded-full",
          dot,
          state === "ready" && "animate-pulse",
        )}
      />
      <span className="hidden sm:inline">{label}</span>
      <span className="sm:hidden">
        {state === "ready" ? "Ready" : state === "checking" ? "…" : "Down"}
      </span>
    </span>
  );
}