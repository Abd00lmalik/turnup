import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

/**
 * PageErrorBoundary - a render error in one page must never take the
 * whole application down (blank screen, dead navigation). This boundary
 * is mounted around the app shell's Outlet, so the shell (navigation,
 * wallet button) stays interactive while the failing page shows a retry.
 */
interface Props {
  children: ReactNode;
  /** Distinguishes boundaries in error reports. */
  label?: string;
}
interface State {
  error: Error | null;
}

export class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    /* Console is the diagnostics channel; nothing is silently swallowed. */
    console.error(`[turnup] page render error (${this.props.label ?? "page"}):`, error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <Card className="mx-auto max-w-lg space-y-3 p-6" role="alert">
          <p className="font-display text-base font-bold text-ink">
            This page hit an unexpected error
          </p>
          <p className="text-[13px] leading-relaxed text-ink-muted">
            The rest of the app is still working. Try the page again - if it
            keeps failing, the chain data may be temporarily unreadable.
          </p>
          <p className="num rounded-lg bg-cream px-3 py-2 text-[12px] text-ink-muted">
            {this.state.error.message || "Unknown error"}
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={this.reset}>
              Try again
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => window.location.assign("/app/home")}
            >
              Back to Home
            </Button>
          </div>
        </Card>
      );
    }
    return this.props.children;
  }
}
