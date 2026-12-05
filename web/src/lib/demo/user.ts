/**
 * ⚠ DEMO USER — NOT A REAL WALLET ⚠
 *
 * The demo wallet and its reservations exist only in this file. They let the
 * full app experience be exercised while the realm is not deployed. Every
 * surface that renders them is labeled "Demo".
 */

import type { MyReservationInfo } from "@/lib/types";
import { ReservationState } from "@/lib/gno/constants";

export const DEMO_WALLET = {
  address: "g1turnupdemowallet0000000000000000000000",
  /** Demo balance shown in the wallet chip — 128 GNOT. */
  balanceUgnot: 128_000_000,
};

export const DEMO_RESERVATIONS: MyReservationInfo[] = [
  {
    eventId: 1,
    state: ReservationState.Active,
    depositUgnot: 5_000_000,
    holder: DEMO_WALLET.address,
    createdAt: Math.floor(Date.now() / 1000) - 86_400 * 2,
  },
  {
    eventId: 3,
    state: ReservationState.Active,
    depositUgnot: 3_000_000,
    holder: DEMO_WALLET.address,
    offeredTo: "g1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    createdAt: Math.floor(Date.now() / 1000) - 86_400 * 5,
  },
  {
    eventId: 5,
    state: ReservationState.CheckedIn,
    depositUgnot: 2_000_000,
    holder: DEMO_WALLET.address,
    createdAt: Math.floor(Date.now() / 1000) - 86_400 * 6,
    checkedInAt: Math.floor(Date.now() / 1000) - 86_400 * 4 + 8 * 3600,
  },
  {
    eventId: 7,
    state: ReservationState.Forfeited,
    depositUgnot: 8_000_000,
    holder: DEMO_WALLET.address,
    createdAt: Math.floor(Date.now() / 1000) - 86_400 * 12,
  },
  {
    eventId: 8,
    state: ReservationState.Refunded,
    depositUgnot: 8_000_000,
    holder: DEMO_WALLET.address,
    createdAt: Math.floor(Date.now() / 1000) - 86_400 * 12,
  },
];
