"use client";

import { useEffect, useRef } from "react";

/**
 * Attach the returned ref to a sentinel element and `onVisible` fires whenever it scrolls
 * into view (with a small prefetch margin). Used to lazily grow long lists without a
 * windowing dependency; the callback is read through a ref so it stays current without
 * re-subscribing on every render.
 *
 * Pass `revision` (e.g. the currently loaded row count) so the observer re-arms after each
 * page: if the sentinel is still on screen once a page renders, the fresh observer fires
 * again and keeps filling the viewport instead of stalling.
 */
export function useSentinel<T extends HTMLElement>(
  onVisible: () => void,
  enabled: boolean,
  revision: unknown = 0,
) {
  const ref = useRef<T | null>(null);
  const callback = useRef(onVisible);

  useEffect(() => {
    callback.current = onVisible;
  }, [onVisible]);

  useEffect(() => {
    void revision;
    const node = ref.current;
    if (!enabled || !node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callback.current();
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, revision]);

  return ref;
}
