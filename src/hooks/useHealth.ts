"use client";

import { useQuery } from "@tanstack/react-query";
import { checkReadiness } from "@/lib/api";

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: checkReadiness,
    refetchInterval: 15_000,
    retry: 0,
  });
}