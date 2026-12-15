package turnup

// qr_isolation_test.gno - QR uniqueness and per-event isolation tests
// (the Phase 4 verification demanded by the owner).
//
// The realm binds each event's check-in secret to that event alone:
// GetEventQR embeds the event ID in the payload and CheckIn(eventID,
// secret) compares the secret against THAT event's stored secret. These
// tests demonstrate the guarantees end to end:
//
//   1. Two events never share one QR payload, even when the organizer
//      reuses the same secret string (the payload's eventID differs and
//      each check-in is evaluated against its own event's reservation).
//   2. A guest holding reservations on BOTH events cannot check into
//      event A with event B's secret - cross-event use is rejected.
//   3. Cancelling an event kills its QR immediately (the secret is
//      wiped), and a cancelled event can never accept check-ins.
//
// Style and helpers follow turnup_test.gno's LOCKED TEST PATTERN.

import (
	"strconv"
	"strings"
	"testing"

	"chain"
	"chain/banker"
)

func TestQRPayloadsAreEventSpecific(cur realm, t *testing.T) {
	fund(wOrg, 10_000_000)
	fund(wA, 10_000_000)
	now := nowSec()

	// Two events with the SAME organizer-chosen secret: even then,
	// the payloads differ because the event ID is part of the payload
	// and every check-in is bound to its own event.
	testing.SetOriginCaller(wOrg)
	testing.SetRealm(testing.NewUserRealm(wOrg))
	testing.SetOriginSend(chain.Coins{})
	idA := CreateEvent(cross(cur), "Event A", "desc", now+40, "Lagos", "",
		deposit, 3, now+50, now+60, now+70, PolicyAttendees, "", "shared-secret-123")
	testing.SetOriginSend(chain.Coins{})
	idB := CreateEvent(cross(cur), "Event B", "desc", now+40, "Abuja", "",
		deposit, 3, now+50, now+60, now+70, PolicyAttendees, "", "shared-secret-123")

	qrA := GetEventQR(idA)
	qrB := GetEventQR(idB)
	if qrA == "" || qrB == "" {
		t.Fatalf("both QR payloads must exist, got %q and %q", qrA, qrB)
	}
	if qrA == qrB {
		t.Fatalf("two different events must never share one QR payload: %q", qrA)
	}
	if EventView(idA).ID != idA || EventView(idB).ID != idB {
		t.Fatal("both events must be readable")
	}
}

func TestCheckInIsolatedAcrossEvents(cur realm, t *testing.T) {
	fund(wOrg, 10_000_000)
	fund(wA, 10_000_000)
	now := nowSec()

	// Two events with DIFFERENT secrets, both created by wOrg.
	testing.SetOriginCaller(wOrg)
	testing.SetRealm(testing.NewUserRealm(wOrg))
	testing.SetOriginSend(chain.Coins{})
	idA := CreateEvent(cross(cur), "Isolation A", "desc", now+40, "Lagos", "",
		deposit, 3, now+50, now+60, now+70, PolicyAttendees, "", "secret-alpha-001")
	testing.SetOriginSend(chain.Coins{})
	idB := CreateEvent(cross(cur), "Isolation B", "desc", now+40, "Lagos", "",
		deposit, 3, now+50, now+60, now+70, PolicyAttendees, "", "secret-bravo-002")

	// wA reserves BOTH events, so a cross-event secret test cannot be
	// explained away by a missing reservation.
	testing.SetOriginCaller(wA)
	testing.SetRealm(testing.NewUserRealm(wA))
	cCoins := chain.Coins{{"ugnot", deposit}}
	testing.SetOriginSend(cCoins)
	banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(wA, realmAddr, cCoins)
	Reserve(cross(cur), idA)
	testing.SetOriginSend(cCoins)
	banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(wA, realmAddr, cCoins)
	Reserve(cross(cur), idB)

	skipTo(60)
	testing.SetOriginCaller(wOrg)
	testing.SetRealm(testing.NewUserRealm(wOrg))
	testing.SetOriginSend(chain.Coins{})
	ActivateCheckIn(cross(cur), idA)
	testing.SetOriginSend(chain.Coins{})
	ActivateCheckIn(cross(cur), idB)

	// Event A's secret must NOT work for event B, and vice versa -
	// the caller holds valid active reservations on both.
	testing.SetOriginCaller(wA)
	testing.SetRealm(testing.NewUserRealm(wA))
	testing.SetOriginSend(chain.Coins{})
	mustPanic(t, func() { CheckIn(cross(cur), idB, "secret-alpha-001") })
	mustPanic(t, func() { CheckIn(cross(cur), idA, "secret-bravo-002") })
	if ReservationState(idA, wA) != ResActive || ReservationState(idB, wA) != ResActive {
		t.Fatal("both reservations must remain active after rejected cross-use")
	}

	// The own-event secrets still work, and checking in to A leaves
	// B completely untouched (independent simultaneous check-ins).
	CheckIn(cross(cur), idA, "secret-alpha-001")
	if ReservationState(idA, wA) != ResCheckedIn {
		t.Fatal("checking in with the own event's secret must succeed")
	}
	if ReservationState(idB, wA) != ResActive {
		t.Fatal("checking in to event A must not affect event B's reservation")
	}
	if len(Attendees(idB)) != 0 {
		t.Fatal("checking in to event A must not record attendance on event B")
	}
}

func TestCancelledEventCheckInRejected(cur realm, t *testing.T) {
	fund(wOrg, 10_000_000)
	fund(wA, 10_000_000)
	now := nowSec()

	testing.SetOriginCaller(wOrg)
	testing.SetRealm(testing.NewUserRealm(wOrg))
	testing.SetOriginSend(chain.Coins{})
	id := CreateEvent(cross(cur), "Cancelled QR", "desc", now+40, "Lagos", "",
		deposit, 3, now+50, now+60, now+70, PolicyAttendees, "", "secret-to-die-003")

	testing.SetOriginCaller(wA)
	testing.SetRealm(testing.NewUserRealm(wA))
	cCoins := chain.Coins{{"ugnot", deposit}}
	testing.SetOriginSend(cCoins)
	banker.NewBanker(banker.BankerTypeRealmSend, cur).SendCoins(wA, realmAddr, cCoins)
	Reserve(cross(cur), id)

	skipTo(60)
	testing.SetOriginCaller(wOrg)
	testing.SetRealm(testing.NewUserRealm(wOrg))
	testing.SetOriginSend(chain.Coins{})
	ActivateCheckIn(cross(cur), id)
	CancelEvent(cross(cur), id)

	// Cancellation wipes the secret and closes check-in: the old QR
	// payload is dead immediately - the payload carries an empty
	// secret and the old secret is gone.
	qr := GetEventQR(id)
	if !strings.HasSuffix(qr, "/") || strings.Contains(qr, "secret-to-die-003") {
		t.Fatalf("cancelled event must expose an empty secret, got %q", qr)
	}
	if qr != "turnup://checkin/"+strconv.FormatUint(id, 10)+"/" {
		t.Fatalf("cancelled event payload shape changed: %q", qr)
	}
	testing.SetOriginCaller(wA)
	testing.SetRealm(testing.NewUserRealm(wA))
	testing.SetOriginSend(chain.Coins{})
	mustPanic(t, func() { CheckIn(cross(cur), id, "secret-to-die-003") })
	mustPanic(t, func() { CheckIn(cross(cur), id, "") })
	if len(Attendees(id)) != 0 {
		t.Fatal("a cancelled event must record no attendance")
	}
	if ReservationState(id, wA) != ResRefunded {
		t.Fatal("cancellation must have refunded the active reservation")
	}
}
