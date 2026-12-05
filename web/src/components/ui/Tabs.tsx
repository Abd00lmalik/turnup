import { useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Accessible tabs: proper roles, aria-selected, arrow-key navigation.
 * Used for the guest/organizer dashboard switch and similar groupings.
 */
export function Tabs({
  items,
  initialId,
  className,
}: {
  items: TabItem[];
  initialId?: string;
  className?: string;
}) {
  const [activeId, setActiveId] = useState(initialId ?? items[0]?.id);
  const baseId = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const moveFocus = (dir: 1 | -1) => {
    const idx = items.findIndex((i) => i.id === activeId);
    const next = items[(idx + dir + items.length) % items.length];
    tabRefs.current[next.id]?.focus();
    setActiveId(next.id);
  };

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label="Sections"
        className="flex gap-1 rounded-xl bg-cream border border-border p-1"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowDown") {
            e.preventDefault();
            moveFocus(1);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            e.preventDefault();
            moveFocus(-1);
          }
        }}
      >
        {items.map((item) => {
          const selected = item.id === activeId;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[item.id] = el;
              }}
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveId(item.id)}
              className={cn(
                "flex-1 rounded-lg px-3 py-2 font-display text-sm font-semibold",
                "transition-colors duration-200",
                selected
                  ? "bg-surface text-ink shadow-card"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item) =>
        item.id === activeId ? (
          <div
            key={item.id}
            role="tabpanel"
            id={`${baseId}-panel-${item.id}`}
            aria-labelledby={`${baseId}-tab-${item.id}`}
            tabIndex={0}
            className="mt-4 focus:outline-none"
          >
            {item.content}
          </div>
        ) : null,
      )}
    </div>
  );
}
