import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "@/components/ui/Spinner";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg";
  /** Shows a spinner and blocks interaction while true. */
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const variantClasses = {
  /* White on #C2551F - WCAG AA (4.5:1) */
  primary:
    "bg-accent-strong text-white hover:bg-accent-deep active:bg-accent-deep shadow-card",
  secondary:
    "bg-surface text-ink border border-border-strong hover:bg-cream shadow-card",
  ghost: "bg-transparent text-ink-muted hover:bg-accent-soft/70 hover:text-ink",
  /* White on #C74646 - WCAG AA (4.8:1) */
  destructive: "bg-error text-white hover:bg-[#A93A3A] shadow-card",
} as const;

const sizeClasses = {
  sm: "h-9 px-3.5 text-sm gap-1.5 rounded-lg",
  md: "h-11 px-5 text-[15px] gap-2 rounded-lg",
  lg: "h-12 px-6 text-base gap-2 rounded-xl",
} as const;

/**
 * Button - the single interactive primitive of the design system.
 * 44px minimum height at md/lg (comfortable mobile tap targets).
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      loading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      className,
      children,
      disabled,
      type = "button",
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
          "group/btn inline-flex items-center justify-center font-display font-semibold",
          "transition-[background-color,border-color,color,transform] duration-200 ease-out select-none",
          "active:scale-[0.98]",
          "disabled:pointer-events-none disabled:opacity-50",
          variantClasses[variant],
          sizeClasses[size],
          fullWidth && "w-full",
          className,
        )}
        {...props}
      >
        {loading ? (
          <Spinner size={size === "lg" ? 20 : 16} className="mr-1" />
        ) : (
          leftIcon
        )}
        {children}
        {!loading && rightIcon}
      </button>
    );
  },
);
