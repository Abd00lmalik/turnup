import { useNavigate } from "react-router-dom";
import { LogoMark } from "@/design/Logo";
import { Button } from "@/components/ui/Button";

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <main
      id="main-content"
      className="flex min-h-dvh flex-col items-center justify-center px-6 text-center"
    >
      <LogoMark size={48} className="text-accent" />
      <h1 className="mt-6 font-display text-3xl font-extrabold text-ink">
        Page not found
      </h1>
      <p className="mt-2 max-w-sm text-ink-muted">
        The spot you are looking for does not exist — it may have been moved
        or never reserved in the first place.
      </p>
      <Button className="mt-8" size="lg" onClick={() => navigate("/")}>
        Back to home
      </Button>
    </main>
  );
}
