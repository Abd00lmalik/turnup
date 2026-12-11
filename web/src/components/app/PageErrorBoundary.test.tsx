import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageErrorBoundary } from "@/components/app/PageErrorBoundary";

/**
 * A render crash inside one page must never take the application down:
 * the boundary keeps the surrounding shell mounted and offers a retry.
 */

function Exploder(): never {
  throw new Error("boom: malformed event field");
}

function Shell() {
  return (
    <div>
      <nav aria-label="shell nav">Navigation stays alive</nav>
      <PageErrorBoundary label="test">
        <Exploder />
      </PageErrorBoundary>
      <button type="button">Wallet button outside the boundary</button>
    </div>
  );
}

describe("PageErrorBoundary", () => {
  it("contains the crash and keeps the shell interactive", () => {
    render(<Shell />);

    expect(screen.getByText("Navigation stays alive")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /wallet button outside the boundary/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/this page hit an unexpected error/i)).toBeInTheDocument();
    expect(screen.getByText(/boom: malformed event field/)).toBeInTheDocument();
  });

  it("offers Try again which resets the boundary (a fresh crash is caught again)", () => {
    render(<Shell />);
    const retry = screen.getByRole("button", { name: /try again/i });
    expect(retry).toBeInTheDocument();
    /* clicking resets; the still-throwing page is caught again */
    retry.click();
    expect(screen.getByText(/this page hit an unexpected error/i)).toBeInTheDocument();
  });

  it("renders children normally when nothing throws", () => {
    render(
      <PageErrorBoundary label="ok">
        <p>All good</p>
      </PageErrorBoundary>,
    );
    expect(screen.getByText("All good")).toBeInTheDocument();
  });
});
