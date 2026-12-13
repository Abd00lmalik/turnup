import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { useApp } from "@/lib/wallet/WalletProvider";
import { QRDisplay } from "@/components/app/QRDisplay";
import { LocationField } from "@/components/app/LocationField";
import { useEventQR } from "@/hooks/useEvents";
import {
  useCreateEvent,
  useDiscoverCreatedEvent,
  describeTxError,
  looksLikeAddress,
} from "@/hooks/useMutations";
import type { SelectedPlace } from "@/lib/places/geoapify";
import type { CreateEventInput } from "@/lib/types";
import { Policy, type PolicyValue } from "@/lib/gno/constants";
import { formatDateTime, formatGnot } from "@/lib/format";
import { cn } from "@/lib/cn";

/** datetime-local value -> unix seconds (local timezone). */
function localInputToUnix(value: string): number {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

/** unix seconds -> datetime-local value (local timezone). */
function unixToLocalInput(sec: number): string {
  const d = new Date(sec * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type Step = 1 | 2 | 3;

/** How long the creation may pend before the waiting hint shows under
 * the button. The chain watchdog (useCreateEvent) resolves a silent
 * wallet after ~RECOVERY_GRACE_MS, so the hint appears while that
 * rescue is already in flight. */
const PENDING_HINT_MS = 15_000;

/** What a successfully created event looks like to the success screen. */
interface CreatedEvent {
  name: string;
  /** The committed CreateEvent transaction (shown for transparency). */
  txHash: string;
  /** Present once the chain lists the event; drives the QR screen. */
  id?: number;
  /** The submitted parameters - the read-only retry matches by them. */
  input: CreateEventInput;
}

/** Create event - three steps, validated against the realm's creation guards. */
export function CreateEventPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { wallet } = useApp();
  const create = useCreateEvent();

  const tNow = Math.floor(Date.now() / 1000);
  const [step, setStep] = useState<Step>(1);
  /* Once the on-chain creation is confirmed, the form is replaced by the
     success screen with the organizer's check-in QR - no navigation
     needed to reach it. When the chain is slow to list the new event, the
     confirmed transaction is still preserved (created-unlisted): the QR
     arrives after a read-only "Find my event" retry, never a second tx. */
  const [created, setCreated] = useState<CreatedEvent | null>(null);
  const qrQuery = useEventQR(created?.id ?? 0, Boolean(created?.id));
  const discoverAgain = useDiscoverCreatedEvent();

  /* While the creation runs longer than expected, reassure the user
     instead of leaving a bare spinner: a mobile wallet can approve,
     broadcast and then never report back, and the app is meanwhile
     checking the chain for the new event (see useCreateEvent's chain
     watchdog - the QR still arrives). */
  const [pendingLong, setPendingLong] = useState(false);
  useEffect(() => {
    if (!create.isPending) {
      setPendingLong(false);
      return;
    }
    const t = setTimeout(() => setPendingLong(true), PENDING_HINT_MS);
    return () => clearTimeout(t);
  }, [create.isPending]);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  /* Metadata of the Geoapify place the organizer picked (venue name,
     place ID, coordinates, Geoapify metadata). The on-chain field
     stores the display string; these are captured for the form preview
     and diagnostics. */
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlace | null>(null);
  const [onlineDetails, setOnlineDetails] = useState("");

  const resetForm = () => {
    setName("");
    setDescription("");
    setLocation("");
    setSelectedPlace(null);
    setOnlineDetails("");
    const t = Math.floor(Date.now() / 1000);
    setEventTime(unixToLocalInput(t + 86_400 * 7));
    setReservationCutoff(unixToLocalInput(t + 86_400 * 5));
    setCheckInOpen(unixToLocalInput(t + 86_400 * 7 - 3_600));
    setEndTime(unixToLocalInput(t + 86_400 * 7 + 4 * 3_600));
    setDepositGnot("5");
    setCapacity("20");
    setPolicy(Policy.Attendees);
    setBeneficiary("");
    setBondGnot("0");
  };

  const [eventTime, setEventTime] = useState(unixToLocalInput(tNow + 86_400 * 7));
  const [reservationCutoff, setReservationCutoff] = useState(
    unixToLocalInput(tNow + 86_400 * 5),
  );
  const [checkInOpen, setCheckInOpen] = useState(
    unixToLocalInput(tNow + 86_400 * 7 - 3_600),
  );
  const [endTime, setEndTime] = useState(
    unixToLocalInput(tNow + 86_400 * 7 + 4 * 3_600),
  );

  const [depositGnot, setDepositGnot] = useState("5");
  const [capacity, setCapacity] = useState("20");
  const [policy, setPolicy] = useState<PolicyValue>(Policy.Attendees);
  const [beneficiary, setBeneficiary] = useState("");
  const [bondGnot, setBondGnot] = useState("0");

  const depositUgnot = Math.round(Number(depositGnot) * 1_000_000);
  const bondUgnot = Math.round(Number(bondGnot) * 1_000_000);
  const cap = Number(capacity);

  /* Step-wise validation mirroring CreateEvent's guards. */
  const errors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (step >= 3) {
      if (!name.trim()) errs.name = "Event name must not be empty";
      if (!location.trim() && !onlineDetails.trim())
        errs.location = "Provide a location or online meeting details";
      const dep = Number(depositGnot);
      if (!Number.isFinite(dep) || dep <= 0) errs.deposit = "Deposit must be a positive GNOT amount";
      if (!Number.isInteger(cap) || cap < 1) errs.capacity = "Capacity must be at least 1";
      if (depositUgnot > 0 && cap > (2 ** 62) / depositUgnot)
        errs.capacity = "Capacity × deposit is too large";
      if (policy === Policy.Beneficiary && !looksLikeAddress(beneficiary.trim()))
        errs.beneficiary = "A valid g1… address is required for the beneficiary policy";
      if (policy !== Policy.Beneficiary && beneficiary.trim())
        errs.beneficiary = "Beneficiary can only be set for the beneficiary policy";
      if (bondUgnot < 0) errs.bond = "Bond cannot be negative";
    }
    const et = localInputToUnix(eventTime);
    const rc = localInputToUnix(reservationCutoff);
    const co = localInputToUnix(checkInOpen);
    const en = localInputToUnix(endTime);
    if (step >= 2) {
      if (rc <= tNow) errs.reservationCutoff = "The reservation cutoff must be in the future";
      if (rc > co) errs.reservationCutoff = "The cutoff must not be after the check-in opening";
      if (co <= 0 || en <= co) errs.checkInOpen = "Check-in must open before the end time";
      if (et <= 0 || et > en) errs.eventTime = "Event time must be positive and not after the end";
    }
    return errs;
  }, [step, name, location, onlineDetails, depositGnot, capacity, policy, beneficiary, bondUgnot, depositUgnot, cap, eventTime, reservationCutoff, checkInOpen, endTime, tNow]);

  const valid = Object.keys(errors).length === 0;

  if (!wallet.address) {
    return (
      <div className="mx-auto max-w-lg pt-10 text-center">
        <h1 className="font-display text-2xl font-extrabold text-ink">
          Connect a wallet to create events
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          The organizer of an event is the wallet that signs its creation.
        </p>
        <Button className="mt-6" onClick={() => navigate("/app/profile")}>
          Go to profile
        </Button>
      </div>
    );
  }

  const submit = () => {
    const input: CreateEventInput = {
      name: name.trim(),
      description: description.trim(),
      eventTime: localInputToUnix(eventTime),
      location: location.trim(),
      onlineDetails: onlineDetails.trim(),
      depositUgnot,
      capacity: cap,
      reservationCutoff: localInputToUnix(reservationCutoff),
      checkInOpen: localInputToUnix(checkInOpen),
      endTime: localInputToUnix(endTime),
      policy,
      beneficiary: policy === Policy.Beneficiary ? beneficiary.trim() : "",
      bondUgnot,
    };
    create.mutate(input, {
      onSuccess: (result) => {
        /* The transaction is committed on-chain in BOTH branches - the
           event exists. "ready" additionally read back its ID, so the QR
           screen renders immediately; "created-unlisted" keeps the
           confirmed result and offers the read-only retry below. */
        if (result.kind === "ready") {
          setCreated({ id: result.eventId, name: input.name, txHash: result.txHash, input });
          toast({
            tone: "success",
            title: "Event created",
            description: result.txHash
              ? "Confirmed on-chain. The check-in QR is ready below."
              : "Confirmed on-chain after a slow wallet response. The check-in QR is ready below.",
          });
        } else {
          setCreated({ name: input.name, txHash: result.txHash, input });
          toast({
            tone: "warning",
            title: "Event created on-chain",
            description:
              "The chain is slow to list it right now. Your event is safe - " +
              "find it below or on your dashboard.",
          });
        }
      },
      onError: (e) => {
        /* Precise outcome copy: a committed-but-unlisted event or a silent
           wallet is NOT a failure - the toast tone and text say so. */
        const { tone, title, description } = describeTxError(e);
        toast({ tone, title, description });
      },
    });
  };

  /* Read-only retry when the confirmed event is not listed yet: this
     re-runs ONLY the discovery read - it never signs or broadcasts a
     second CreateEvent transaction. */
  const retryFindEvent = () => {
    if (!created || !wallet.address) return;
    discoverAgain.mutate(
      { organizer: wallet.address, input: created.input },
      {
        onSuccess: (id) => {
          setCreated({ ...created, id });
          toast({
            tone: "success",
            title: "Event found",
            description: "Here is your organizer check-in QR.",
          });
        },
        onError: () => {
          toast({
            tone: "warning",
            title: "Still not listed",
            description:
              "The chain is still catching up. Nothing was lost - try again " +
              "in a moment or find it on your dashboard.",
          });
        },
      },
    );
  };

  if (created) {
    /* ---- creation success screen ---- */
    if (!created.id) {
      /* Confirmed on-chain, but the chain has not listed the event yet
         (degraded RPC): the transaction result is PRESERVED - the user
         retries the read-only discovery or opens the dashboard. The
         creation itself is never repeated. */
      return (
        <div className="mx-auto max-w-2xl space-y-6 pb-24 sm:pb-0">
          <Card className="space-y-5 p-6">
            <div className="flex items-start gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong"
                aria-hidden="true"
              >
                <svg width="20" height="20" viewBox="0 0 20 20">
                  <path
                    d="M4.5 10.5l3.5 3.5 7.5-8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <div className="min-w-0">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-success-strong">
                  Event confirmed on-chain
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">
                  {created.name}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                  Your event exists and the transaction committed - the
                  network is just slow to list it right now. Nothing was
                  lost, and you do not need to create it again.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-cream p-4">
              <dl className="space-y-1 text-[12px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="shrink-0 text-ink-muted">Transaction</dt>
                  <dd className="num min-w-0 truncate font-semibold text-ink">
                    {created.txHash}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                className="flex-1"
                onClick={retryFindEvent}
                loading={discoverAgain.isPending}
              >
                {discoverAgain.isPending ? "Looking for your event…" : "Find my event"}
              </Button>
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => navigate("/app/dashboard")}
              >
                Go to dashboard
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    /* The event is listed: show the organizer check-in QR immediately,
       no navigation needed to reach it. */
    return (
      <div className="mx-auto max-w-2xl space-y-6 pb-24 sm:pb-0">
        <Card className="space-y-5 p-6">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong"
              aria-hidden="true"
            >
              <svg width="20" height="20" viewBox="0 0 20 20">
                <path
                  d="M4.5 10.5l3.5 3.5 7.5-8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-success-strong">
                Event confirmed on-chain
              </p>
              <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink">
                {created.name}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                This is your organizer check-in QR. Save it or share it with
                attendees - they scan it at the event to check in and get
                their deposit back.
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 rounded-xl bg-cream p-5">
            {qrQuery.data ? (
              <QRDisplay
                payload={qrQuery.data}
                eventId={created.id}
                size={200}
                caption="Organizer check-in QR - one shared code for every reservation holder."
              />
            ) : qrQuery.isError ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <p className="text-[13px] text-ink-muted">
                  The check-in code could not be loaded here. Retry, or find
                  it on the event's manage page.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void qrQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              <p className="py-8 text-[13px] text-ink-muted">Loading check-in QR…</p>
            )}
            <p className="mt-1 max-w-xs text-center text-[12px] leading-relaxed text-ink-muted">
              The QR activates for guests once you start check-in from the
              manage page during the event window.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              className="flex-1"
              onClick={() => navigate(`/app/events/${created.id}`)}
            >
              View event page
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => {
                setCreated(null);
                resetForm();
                setStep(1);
              }}
            >
              Create another
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const stepTabs = (
    <ol className="flex items-center gap-2" aria-label="Progress">
      {(["What", "When", "Rules"] as const).map((label, i) => {
        const n = (i + 1) as Step;
        const state = step === n ? "current" : step > n ? "done" : "todo";
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              aria-current={state === "current" ? "step" : undefined}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full font-display text-[13px] font-bold",
                state === "current" && "bg-accent-strong text-white",
                state === "done" && "bg-success-soft text-success-strong",
                state === "todo" && "bg-cream text-ink-muted",
              )}
            >
              {state === "done" ? "✓" : n}
            </span>
            <span
              className={cn(
                "font-display text-[13px] font-semibold",
                state === "current" ? "text-ink" : "text-ink-muted",
              )}
            >
              {label}
            </span>
            {i < 2 && <span aria-hidden="true" className="h-px w-4 bg-border-strong" />}
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-24 sm:pb-0">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          Create an event
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Financial parameters lock with the first reservation, so set them right.
        </p>
      </div>
      {stepTabs}

      {step === 1 && (
        <Card className="space-y-4 p-5">
          <Input
            label="Event name"
            placeholder="Gno Builders Meetup · Lisbon"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Textarea
            label="Description"
            placeholder="What should guests know?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <LocationField
            label="Location"
            placeholder="Bayero University Kano, Ado Bayero Mall…"
            value={location}
            onChange={setLocation}
            onPlaceSelected={setSelectedPlace}
            hint="Leave empty for online-only events"
          />
          <Input
            label="Online details"
            placeholder="Meeting link is shared with holders"
            value={onlineDetails}
            onChange={(e) => setOnlineDetails(e.target.value)}
            hint="At least one of location or online details is required"
          />
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4 p-5">
          <Input
            label="Event time"
            type="datetime-local"
            value={eventTime}
            onChange={(e) => setEventTime(e.target.value)}
          />
          <Input
            label="Reservation cutoff"
            type="datetime-local"
            value={reservationCutoff}
            onChange={(e) => setReservationCutoff(e.target.value)}
            hint="Last moment to reserve or accept transfers"
            error={errors.reservationCutoff}
          />
          <Input
            label="Check-in opens"
            type="datetime-local"
            value={checkInOpen}
            onChange={(e) => setCheckInOpen(e.target.value)}
          />
          <Input
            label="Event ends"
            type="datetime-local"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            error={errors.checkInOpen || errors.eventTime}
          />
        </Card>
      )}

      {step === 3 && (
        <Card className="space-y-4 p-5">
          <Input
            label="Refundable deposit (GNOT)"
            type="number"
            min="0.000001"
            step="any"
            inputMode="decimal"
            value={depositGnot}
            onChange={(e) => setDepositGnot(e.target.value)}
            suffixNode="GNOT"
            error={errors.deposit}
            hint="Refunded automatically at check-in"
          />
          <Input
            label="Capacity"
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            error={errors.capacity}
          />
          <Input
            label="Optional organizer bond (GNOT)"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={bondGnot}
            onChange={(e) => setBondGnot(e.target.value)}
            suffixNode="GNOT"
            error={errors.bond}
            hint="Compensates holders if you cancel or fail to open check-in"
          />

          <fieldset>
            <legend className="mb-1.5 font-display text-sm font-semibold text-ink">
              No-show deposit policy
            </legend>
            <div className="space-y-2">
              {(
                [
                  [Policy.Attendees, "Split among attendees", "Forfeits are divided equally between everyone who checked in"],
                  [Policy.Organizer, "To the organizer", "You receive every forfeited deposit"],
                  [Policy.Beneficiary, "To a beneficiary", "Forfeits go to a wallet you designate"],
                ] as const
              ).map(([value, title, sub]) => (
                <label
                  key={value}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors",
                    policy === value
                      ? "border-accent-strong bg-accent-soft/50"
                      : "border-border-strong bg-surface hover:bg-cream",
                  )}
                >
                  <input
                    type="radio"
                    name="policy"
                    value={value}
                    checked={policy === value}
                    onChange={() => setPolicy(value)}
                    className="mt-1 accent-[#C2551F]"
                  />
                  <span>
                    <span className="block font-display text-sm font-bold text-ink">
                      {title}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-muted">
                      {sub}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {policy === Policy.Beneficiary && (
            <Input
              label="Beneficiary address"
              placeholder="g1…"
              value={beneficiary}
              onChange={(e) => setBeneficiary(e.target.value)}
              error={errors.beneficiary}
            />
          )}

          {/* summary */}
          <div className="rounded-xl bg-cream p-4">
            <p className="font-display text-sm font-bold text-ink">Review</p>
            <dl className="mt-2 space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-4">
                <dt className="text-ink-muted">Deposit</dt>
                <dd className="num font-semibold text-ink">{formatGnot(depositUgnot)} GNOT</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-muted">Capacity</dt>
                <dd className="num font-semibold text-ink">{capacity}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-muted">Reservations close</dt>
                <dd className="num font-semibold text-ink">
                  {formatDateTime(localInputToUnix(reservationCutoff))}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-muted">Event</dt>
                <dd className="num font-semibold text-ink">
                  {formatDateTime(localInputToUnix(eventTime))}
                </dd>
              </div>
              {location.trim() && (
                <div className="flex flex-col gap-0.5">
                  <dt className="text-ink-muted">Location</dt>
                  <dd className="font-semibold text-ink">
                    {location.trim()}
                    {selectedPlace ? (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          selectedPlace.formattedAddress || location.trim(),
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-2 text-[12px] font-bold text-accent-deep underline underline-offset-2"
                      >
                        Open in Google Maps
                      </a>
                    ) : null}
                  </dd>
                </div>
              )}
              {bondUgnot > 0 && (
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-muted">Your bond</dt>
                  <dd className="num font-semibold text-ink">{formatGnot(bondUgnot)} GNOT</dd>
                </div>
              )}
            </dl>
            {!valid && (
              <p className="mt-3 text-[13px] font-medium text-error">
                Fix the highlighted fields to continue.
              </p>
            )}
          </div>
        </Card>
      )}

      <div className="flex items-center justify-between gap-3">
        <Button
          variant="secondary"
          onClick={() => setStep((s) => (s === 1 ? 1 : ((s - 1) as Step)))}
          disabled={step === 1}
        >
          Back
        </Button>
        {step < 3 ? (
          <Button onClick={() => setStep((s) => ((s + 1) as Step))}>Continue</Button>
        ) : (
          <Button
            size="lg"
            loading={create.isPending}
            disabled={!valid}
            onClick={submit}
          >
            {create.isPending ? "Creating on-chain…" : "Create event"}
          </Button>
        )}
      </div>
      {create.isPending && pendingLong && (
        <p
          role="status"
          className="mx-auto max-w-md text-center text-[13px] leading-relaxed text-ink-muted"
        >
          Taking longer than usual. If you approved in your wallet, the
          event is usually already on-chain - we are checking the chain
          and will show your check-in QR here. Keep this page open and do
          not create the event again.
        </p>
      )}
    </div>
  );
}
