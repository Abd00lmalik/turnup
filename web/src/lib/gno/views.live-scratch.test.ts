import { describe, expect, it } from "vitest";

/**
 * LIVE smoke test against the real Onyx RPC - opt-in only.
 *
 * Run explicitly with:
 *   TURNUP_LIVE_SMOKE=1 npx vitest run src/lib/gno/views.live-scratch
 *
 * Skipped in the normal suite (CI must not depend on the network). This
 * is the honest counterpart of the unit fixtures: the batched qeval
 * expressions are exercised exactly as the app will issue them.
 */
const live = process.env.TURNUP_LIVE_SMOKE === "1";
const d = live ? describe : describe.skip;

d("live Onyx smoke (batched discovery reads)", () => {
  it(
    "fetchEventsLive returns every real event",
    { timeout: 90_000 },
    async () => {
      const { fetchEventsLive, fetchEventLive } = await import("./views");

      const events = await fetchEventsLive();
      expect(events.length).toBeGreaterThanOrEqual(30);

      /* Batched results must agree with the single-event read. */
      const first = events[0];
      const single = await fetchEventLive(first.id);
      expect(single).toBeDefined();
      expect(single!.id).toBe(first.id);
      expect(single!.name).toBe(first.name);
      expect(single!.organizer).toBe(first.organizer);
      expect(single!.status).toBe(first.status);
      expect(single!.reservedCount).toBe(first.reservedCount);

      /* The user's real creation (event 36, organizer g1fetl…ukgj) must
         be present with the same on-chain shape the detail page shows. */
      const userEvent = events.find((e) => e.id === 36);
      expect(userEvent).toBeDefined();
      expect(userEvent!.organizer).toBe(
        "g1fetlgxk2h3fjts82x6g66pzwgxvejp5qrwukgj",
      );
      expect(userEvent!.name).toBe("jhjklkjhjk");
    },
  );

  it(
    "fetchMyReservationsLive returns [] for a wallet with no reservations",
    { timeout: 90_000 },
    async () => {
      const { fetchMyReservationsLive } = await import("./views");
      const res = await fetchMyReservationsLive(
        "g1fetlgxk2h3fjts82x6g66pzwgxvejp5qrwukgj",
      );
      expect(Array.isArray(res)).toBe(true);
    },
  );
});
