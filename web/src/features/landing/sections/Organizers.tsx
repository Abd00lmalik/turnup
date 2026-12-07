import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Reveal } from "@/components/landing/Reveal";

const points = [
  {
    title: "Set the rules once",
    body: "Deposit, capacity, cutoff and no-show policy are locked at creation, so guests always know what they agreed to.",
  },
  {
    title: "One QR for the whole door",
    body: "Activate check-in when the event starts. One shared QR admits every reservation holder; rotate the secret anytime.",
  },
  {
    title: "Attendance you can read",
    body: "Live counts of reservations and check-ins, straight from the chain. No spreadsheets, no ticketing fees.",
  },
  {
    title: "Skin in the game",
    body: "An optional bond tells guests you will show up too. Miss your own event and the bond goes to them.",
  },
];

export function Organizers() {
  const navigate = useNavigate();
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <Reveal>
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-[0.14em] text-accent-strong">
                For organizers
              </p>
              <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                Run events people actually attend
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-ink-muted sm:text-base">
                A refundable deposit filters out the maybe's. The ones who
                reserve are the ones who come, and if they don't, your
                committed guests split the forfeits.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button onClick={() => navigate("/app/create")}>
                  Create your first event
                </Button>
                <Button variant="secondary" onClick={() => navigate("/app/dashboard")}>
                  See the organizer view
                </Button>
              </div>
            </div>
          </Reveal>
          <div className="grid gap-3 sm:grid-cols-2">
            {points.map((p, i) => (
              <Reveal key={p.title} delay={i * 90} className="h-full">
                <Card interactive className="h-full p-5">
                  <h3 className="font-display text-[15px] font-bold text-ink">
                    {p.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                    {p.body}
                  </p>
                </Card>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
