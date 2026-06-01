import { useEffect } from "react";

/** Runs `fn` immediately when enabled, then on every `intervalMs` until disabled or unmount. */
export function usePolling(
  fn: () => void | Promise<void>,
  enabled: boolean,
  intervalMs: number,
) {
  useEffect(() => {
    if (!enabled) return;
    void fn();
    const id = setInterval(() => void fn(), intervalMs);
    return () => clearInterval(id);
  }, [enabled, fn, intervalMs]);
}
