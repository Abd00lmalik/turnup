import type { EventInfo } from "@/lib/types";
import { classifyEvent } from "@/lib/events/categorize";
import { previewEvents } from "@/lib/preview/previewData";

/**
 * LANDING-PAGE DEMO EVENTS (owner-approved rule change, 2026-12-13).
 *
 * Previously the preview dataset was ONLY visible with the explicit
 * Profile toggle ("never a fallback"). The owner changed exactly one
 * part of that rule: when the landing page's "What's on" section has
 * NO real open events to show - either the realm lists none, or Onyx
 * is unreachable - it now shows the clearly-labeled sample events so
 * the landing page is never dead. The samples keep their "[Sample]"
 * name prefix and their 900-range ids, the section header states they
 * are not on the blockchain, and opening one turns on the ordinary
 * Preview mode (with its unmistakable banner).
 *
 * Everything OUTSIDE the landing "What's on" section keeps the old
 * rule: live reads only, errors are honest, nothing falls back.
 */

/** The open-phase sample events, sorted exactly like the real
    "What's on" list (accepting first, then by event time). Pure. */
export function landingDemoEvents(nowSec: number): EventInfo[] {
  return previewEvents()
    .map((event) => ({ event, cls: classifyEvent(event, nowSec) }))
    .filter(({ cls }) => cls.category === "open" || cls.category === "checkin")
    .sort((a, b) => {
      const rank = (x: typeof a) =>
        x.cls.category === "open" && x.cls.availability === "accepting" ? 0 : 1;
      return rank(a) - rank(b) || a.event.eventTime - b.event.eventTime;
    })
    .slice(0, 6)
    .map(({ event }) => event);
}
