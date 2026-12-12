"use client";
import { useEffect, useRef } from "react";

/** Calls fn every `ms` while `active`, and once right away. Skips while the tab is hidden. */
export function usePoll(fn: () => Promise<void> | void, ms: number, active = true) {
  const saved = useRef(fn);
  useEffect(() => {
    saved.current = fn;
  }, [fn]);
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          await saved.current();
        } catch {
          // keep polling through blips
        }
      }
      if (!stopped) timer = setTimeout(tick, ms);
    };
    let timer = setTimeout(tick, ms);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [ms, active]);
}
