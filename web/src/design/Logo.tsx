/**
 * TurnUp logo - inline React components.
 *
 * Concept: "the pin that checks in" - a location pin whose inner dot is a
 * checkmark. Showing up *is* the commitment; the deposit is only the proof.
 *
 * The lockup renders the wordmark as real DOM text (not SVG <text>) so it
 * always uses the loaded brand font, scales crisply and is accessible.
 * Static SVG exports of every variant live in `src/assets/logo/`.
 */

import { forwardRef, type SVGProps } from "react";
import { cn } from "@/lib/cn";

type Size = number | string;

export interface LogoMarkProps extends SVGProps<SVGSVGElement> {
  /** Filled (brand) or outline (subtle) variant. */
  variant?: "filled" | "outline";
  size?: Size;
}

/** Standalone symbol - the pin that checks in. */
export const LogoMark = forwardRef<SVGSVGElement, LogoMarkProps>(
  function LogoMark({ variant = "filled", size = 32, ...props }, ref) {
    return (
      <svg
        ref={ref}
        viewBox="0 0 32 32"
        width={size}
        height={size}
        role="img"
        aria-label="TurnUp"
        {...props}
      >
        {variant === "filled" ? (
          <>
            <path
              d="M16 2.75C22.2 2.75 27.25 7.57 27.25 13.53C27.25 17.85 24.1 22.72 20.63 25.87C18.5 27.44 16 29.25 16 29.25C16 29.25 13.5 27.44 11.37 25.87C7.9 22.72 4.75 17.85 4.75 13.53C4.75 7.57 9.8 2.75 16 2.75Z"
              fill="currentColor"
            />
            <path
              d="M10.6 13.2L14.9 17.6L21.9 10.4"
              fill="none"
              stroke="var(--color-cream)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <path
              d="M16 2.75C22.2 2.75 27.25 7.57 27.25 13.53C27.25 17.85 24.1 22.72 20.63 25.87C18.5 27.44 16 29.25 16 29.25C16 29.25 13.5 27.44 11.37 25.87C7.9 22.72 4.75 17.85 4.75 13.53C4.75 7.57 9.8 2.75 16 2.75Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
            />
            <path
              d="M10.6 13.2L14.9 17.6L21.9 10.4"
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
      </svg>
    );
  },
);

export interface LogoLockupProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** Symbol height in px; the wordmark scales with it. */
  size?: number;
  /** Variant for dark backgrounds. */
  onDark?: boolean;
  /** Hide the wordmark and show only the symbol. */
  markOnly?: boolean;
}

/** Full lockup - symbol + wordmark as DOM text (always crisp, accessible). */
export const LogoLockup = forwardRef<HTMLSpanElement, LogoLockupProps>(
  function LogoLockup(
    { size = 28, onDark = false, markOnly = false, className, ...props },
    ref,
  ) {
    return (
      <span
        ref={ref}
        className={cn(
          "inline-flex items-center gap-2 select-none",
          className,
        )}
        {...props}
      >
        <LogoMark
          variant="filled"
          size={size}
          className={onDark ? "text-accent" : "text-accent"}
        />
        {!markOnly && (
          <span
            className={cn(
              "font-display font-extrabold tracking-tight leading-none",
              onDark ? "text-cream" : "text-ink",
            )}
            style={{ fontSize: size * 0.82 }}
          >
            Turn<span className="text-accent">Up</span>
          </span>
        )}
      </span>
    );
  },
);

export interface AppIconProps extends SVGProps<SVGSVGElement> {
  size?: Size;
}

/** Rounded-square app icon (cream tile, orange pin). */
export const AppIcon = forwardRef<SVGSVGElement, AppIconProps>(
  function AppIcon({ size = 96, ...props }, ref) {
    return (
      <svg
        ref={ref}
        viewBox="0 0 96 96"
        width={size}
        height={size}
        role="img"
        aria-label="TurnUp app icon"
        {...props}
      >
        <rect width="96" height="96" rx="24" fill="var(--color-cream)" />
        <g transform="translate(16,10) scale(2)">
          <path
            d="M16 2.75C22.2 2.75 27.25 7.57 27.25 13.53C27.25 17.85 24.1 22.72 20.63 25.87C18.5 27.44 16 29.25 16 29.25C16 29.25 13.5 27.44 11.37 25.87C7.9 22.72 4.75 17.85 4.75 13.53C4.75 7.57 9.8 2.75 16 2.75Z"
            fill="var(--color-accent)"
          />
          <path
            d="M10.6 13.2L14.9 17.6L21.9 10.4"
            fill="none"
            stroke="var(--color-cream)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    );
  },
);
