import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: string;
  hint?: string;
  error?: string;
  /** Rendered inside the field, left of the input (e.g. unit). */
  prefixNode?: ReactNode;
  /** Rendered inside the field, right of the input (e.g. currency). */
  suffixNode?: ReactNode;
  size?: "sm" | "md";
}

/** Labelled text input with hint/error wiring (aria-describedby). */
export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input(
    { label, hint, error, prefixNode, suffixNode, size = "md", className, id, ...props },
    ref,
  ) {
    const autoId = useId();
    const inputId = id ?? autoId;
    const hintId = `${inputId}-hint`;
    const errorId = `${inputId}-error`;
    const describedBy =
      [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") ||
      undefined;

    const field = (
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "w-full bg-surface text-ink placeholder:text-ink-muted/60",
          "border border-border-strong rounded-lg",
          "focus:outline-none",
          size === "sm" ? "h-9 px-3 text-sm" : "h-11 px-3.5 text-[15px]",
          error && "border-error",
          prefixNode ? "pl-3" : "",
          suffixNode ? "pr-3" : "",
          !prefixNode && !suffixNode && className,
        )}
        {...props}
      />
    );

    return (
      <div className={cn("w-full", !(!prefixNode && !suffixNode) && className)}>
        {label && (
          <label
            htmlFor={inputId}
            className="mb-1.5 block font-display text-sm font-semibold text-ink"
          >
            {label}
          </label>
        )}
        {prefixNode || suffixNode ? (
          <div
            className={cn(
              "flex items-center gap-2 rounded-lg border bg-surface",
              "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent",
              error ? "border-error" : "border-border-strong",
              size === "sm" ? "h-9 px-1" : "h-11 px-1.5",
            )}
          >
            {prefixNode && (
              <span className="text-sm text-ink-muted select-none">
                {prefixNode}
              </span>
            )}
            {field}
            {suffixNode && (
              <span className="text-sm font-medium text-ink-muted select-none">
                {suffixNode}
              </span>
            )}
          </div>
        ) : (
          field
        )}
        {hint && !error && (
          <p id={hintId} className="mt-1.5 text-[13px] text-ink-muted">
            {hint}
          </p>
        )}
        {error && (
          <p
            id={errorId}
            role="alert"
            className="mt-1.5 text-[13px] font-medium text-error"
          >
            {error}
          </p>
        )}
      </div>
    );
  },
);
