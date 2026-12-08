/**
 * ⚠ DEMO DATASET PERSONA - NOT A WALLET ⚠
 *
 * This address only attributes rows inside the simulated preview dataset
 * (holder/organizer fields of the demo store). It is never connectable,
 * never shown as a connected wallet, never signs and never submits - the
 * wallet connection flow is Adena-only (src/lib/wallet/).
 * Every surface that renders this data is labeled as preview/demo.
 */

import type { MyReservationInfo } from "@/lib/types";
import { ReservationState } from "@/lib/gno/constants";

export const DEMO_WALLET = {
  address: "g1turnupdemowallet0000000000000000000000",
  /** Demo balance shown in the wallet chip - 128 GNOT. */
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
