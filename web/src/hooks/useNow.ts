import { useEffect, useState } from "react";

/**
 * Ticking clock hook — one shared time source for countdowns. Renders are
 * limited to once per interval; components consuming it stay cheap.
 * (Countdown text is content, not decorative motion — it updates for
 * reduced-motion users too.)
 */
export function useNow(intervalMs = 1_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
