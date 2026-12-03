"use client";

import { cn } from "@/lib/cn";
import { useHealth } from "@/hooks/useHealth";
import { RefreshIcon, SpinnerIcon } from "@/components/icons";

export function ConnectionBadge() {
  const { data, isLoading, isFetching, refetch } = useHealth();

  const state = isLoading ? "checking" : data?.ok ? "ready" : "down";
  const label =
    state === "checking"
      ? "Checking..."
      : state === "ready"
        ? "Server ready"
        : data?.status === "unreachable"
          ? "Unreachable"
          : "Unavailable";
  const dot =
    state === "checking" ? "bg-muted-foreground" : state === "ready" ? "bg-accent" : "bg-danger";

  return (
    <button
      type="button"
      onClick={() => void refetch()}
      disabled={isFetching}
      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default"
      title={data?.detail ?? "Server readiness (/readyz) — click to refresh"}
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
        {state === "ready" ? "Ready" : state === "checking" ? "..." : "Down"}
      </span>
      {isFetching ? (
        <SpinnerIcon className="h-3.5 w-3.5" />
      ) : (
        <RefreshIcon className="h-3.5 w-3.5" />
      )}
    </button>
  );
}
