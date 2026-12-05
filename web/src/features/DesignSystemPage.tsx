import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Badge } from "@/components/ui/Badge";
import {
  EventStatusBadge,
  ReservationStatusBadge,
} from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { LogoLockup, LogoMark, AppIcon } from "@/design/Logo";
import { formatGnot, shortAddress } from "@/lib/format";
import {
  EventOutcome,
  EventStatus,
  ReservationState as ResState,
} from "@/lib/gno/constants";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const swatches: Array<[string, string, string]> = [
  ["cream", "#FFF7ED", "60% — canvas"],
  ["surface", "#FFFFFF", "30% — cards/surfaces"],
  ["accent", "#EA7137", "10% — brand accent"],
  ["accent-strong", "#C2551F", "buttons (AA w/ white)"],
  ["accent-deep", "#A8430F", "accent text (AA on cream)"],
  ["ink", "#292929", "primary text"],
  ["ink-muted", "#71665D", "secondary text"],
  ["border", "#E9E1D8", "borders"],
  ["success", "#25845B", "success (icons/borders)"],
  ["warning", "#B7791F", "warning (icons/borders)"],
  ["error", "#C74646", "error text (AA on white)"],
];

/**
 * Living style guide — internal QA page proving every token and component
 * renders. Unlinked from navigation on purpose.
 */
export function DesignSystemPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [demoError, setDemoError] = useState(false);
  const { toast } = useToast();

  return (
    <main id="main-content" className="mx-auto max-w-3xl px-6 py-10">
      <LogoLockup size={34} />
      <h1 className="mt-4 font-display text-2xl font-extrabold text-ink">
        Design system
      </h1>
      <p className="mt-1 text-sm text-ink-muted">
        Living style guide — tokens, logo and component library.
      </p>

      <Section title="Logo">
        <Card className="flex flex-wrap items-center gap-6 p-6">
          <div className="flex flex-col items-center gap-2">
            <LogoLockup size={30} />
            <span className="text-xs text-ink-muted">primary lockup</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <LogoMark size={36} className="text-accent" />
            <span className="text-xs text-ink-muted">symbol</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <LogoMark variant="outline" size={36} className="text-ink" />
            <span className="text-xs text-ink-muted">outline</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <AppIcon size={48} />
            <span className="text-xs text-ink-muted">app icon</span>
          </div>
        </Card>
      </Section>

      <Section title="Palette">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {swatches.map(([name, hex, usage]) => (
            <Card key={name} className="p-3">
              <div
                className="h-12 rounded-lg border border-border"
                style={{ backgroundColor: hex }}
              />
              <p className="mt-2 font-display text-sm font-semibold text-ink">
                {name}
              </p>
              <p className="text-xs text-ink-muted">
                <span className="num">{hex}</span> · {usage}
              </p>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="Buttons">
        <Card className="flex flex-wrap items-center gap-3 p-6">
          <Button>Reserve spot</Button>
          <Button loading>Sending…</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Cancel event</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button disabled>Disabled</Button>
        </Card>
      </Section>

      <Section title="Inputs">
        <Card className="grid gap-4 p-6 sm:grid-cols-2">
          <Input label="Deposit amount" suffixNode="GNOT" defaultValue="5" />
          <Input
            label="Beneficiary address"
            placeholder="g1…"
            error={demoError ? "Enter a valid g1… address" : undefined}
          />
          <Input label="With hint" hint="Shown under the field" />
          <Input label="Disabled" disabled defaultValue="read only" />
          <div className="sm:col-span-2">
            <Textarea label="Description" placeholder="What should guests know?" />
          </div>
          <Button variant="secondary" onClick={() => setDemoError((v) => !v)}>
            Toggle field error
          </Button>
        </Card>
      </Section>

      <Section title="Badges & statuses">
        <Card className="flex flex-wrap items-center gap-2 p-6">
          <Badge>neutral</Badge>
          <Badge tone="accent" dot>
            accent
          </Badge>
          <Badge tone="success" dot>
            success
          </Badge>
          <Badge tone="warning" dot>
            warning
          </Badge>
          <Badge tone="error" dot>
            error
          </Badge>
          <EventStatusBadge status={EventStatus.Open} />
          <EventStatusBadge status={EventStatus.CheckInActive} />
          <EventStatusBadge
            status={EventStatus.Settled}
            outcome={EventOutcome.Completed}
          />
          <EventStatusBadge status={EventStatus.Cancelled} />
          <ReservationStatusBadge state={ResState.Active} />
          <ReservationStatusBadge state={ResState.CheckedIn} />
          <ReservationStatusBadge state={ResState.Refunded} />
          <ReservationStatusBadge state={ResState.Forfeited} />
        </Card>
      </Section>

      <Section title="Numbers & addresses (tabular numerals)">
        <Card className="space-y-2 p-6">
          <p className="num text-lg font-semibold text-ink">
            {formatGnot(5_000_000)} GNOT · {formatGnot(2_500_000)} GNOT ·{" "}
            {formatGnot(1_234_567)} GNOT
          </p>
          <p className="num text-sm text-ink-muted">
            {shortAddress("g1fnakf9vrd6uqn8qdmp88yam4p0ngy572answ9f")}
          </p>
        </Card>
      </Section>

      <Section title="Tabs">
        <Tabs
          items={[
            {
              id: "guest",
              label: "Guest view",
              content: (
                <Card className="p-4 text-sm text-ink-muted">
                  Deposit states from the guest perspective.
                </Card>
              ),
            },
            {
              id: "organizer",
              label: "Organizer view",
              content: (
                <Card className="p-4 text-sm text-ink-muted">
                  Capacity, attendance and bond.
                </Card>
              ),
            },
          ]}
        />
      </Section>

      <Section title="Feedback">
        <Card className="flex flex-wrap gap-3 p-6">
          <Button
            variant="secondary"
            onClick={() =>
              toast({ tone: "success", title: "Deposit refunded" })
            }
          >
            Success toast
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast({
                tone: "error",
                title: "Transaction rejected",
                description: "You dismissed the request in your wallet.",
              })
            }
          >
            Error toast
          </Button>
          <Button variant="secondary" onClick={() => setModalOpen(true)}>
            Open modal
          </Button>
          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title="Cancel this event?"
            description="Every outstanding deposit is refunded in the same transaction. This cannot be undone."
            footer={
              <>
                <Button variant="secondary" onClick={() => setModalOpen(false)}>
                  Keep event
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel event
                </Button>
              </>
            }
          >
            <p className="text-sm leading-relaxed text-ink-muted">
              On cancellation the realm refunds every active reservation and
              splits your bond equally among active holders.
            </p>
          </Modal>
        </Card>
      </Section>

      <Section title="Empty & loading states">
        <div className="grid gap-3 sm:grid-cols-2">
          <EmptyState
            title="No events yet"
            description="Events you create will appear here."
          />
          <SkeletonCard />
        </div>
        <Card className="mt-3 flex items-center gap-3 p-6">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-16" />
        </Card>
      </Section>
    </main>
  );
}
