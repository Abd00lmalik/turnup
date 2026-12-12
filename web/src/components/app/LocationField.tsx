import {
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";
import type { PlaceSuggestion, SelectedPlace } from "@/lib/places/geoapify";

/**
 * LocationField - event location with Geoapify autocomplete.
 *
 * Behavior:
 *  - typing shows real Geoapify suggestions (venues, addresses);
 *  - selecting one resolves the full place (formatted address, venue
 *    name, place ID, coordinates, Geoapify metadata) and populates the
 *    field with the complete formatted address;
 *  - manual typing always stays possible (fallback when the API key is
 *    not configured, the API fails, or the venue is not found);
 *  - nothing here crashes on API errors: the field silently degrades to
 *    the manual input and says so.
 */

export interface LocationFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  /** Notifies the parent of the resolved place metadata. */
  onPlaceSelected?: (place: SelectedPlace | null) => void;
  hint?: string;
  error?: string;
  placeholder?: string;
  disabled?: boolean;
}

/** Debounce for suggestion fetches (keeps Geoapify API usage sane). */
const SUGGEST_DEBOUNCE_MS = 350;
const MIN_SUGGEST_INPUT = 3;

export function LocationField({
  label = "Location",
  value,
  onChange,
  onPlaceSelected,
  hint,
  error,
  placeholder = "Search a venue or address…",
  disabled,
}: LocationFieldProps) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [noResults, setNoResults] = useState(false);
  const [selected, setSelected] = useState<SelectedPlace | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  /* Lazy-import the places module so pages that never open the create
     form do not pay for the loader chunk. */
  const [placesApi, setPlacesApi] = useState<{
    suggestions: (input: string) => Promise<PlaceSuggestion[]>;
    resolve: (s: PlaceSuggestion) => Promise<SelectedPlace> | SelectedPlace;
    configured: boolean;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const mod = await import("@/lib/places/geoapify");
        if (cancelled) return;
        setPlacesApi({
          suggestions: (input) => mod.fetchPlaceSuggestions(input),
          resolve: (s) => mod.resolveSelectedPlace(s),
          configured: mod.placesConfigured(),
        });
      } catch {
        /* module-level failure: manual mode silently */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* Fetch suggestions (debounced) while the user types. */
  useEffect(() => {
    if (!placesApi?.configured) return;
    const q = value.trim();
    if (q.length < MIN_SUGGEST_INPUT) {
      setSuggestions([]);
      setOpen(false);
      setNoResults(false);
      return;
    }
    let cancelled = false;
    setNoResults(false);
    setLoadingSuggestions(true);
    const t = window.setTimeout(() => {
      placesApi
        .suggestions(q)
        .then((list) => {
          if (cancelled) return;
          setSuggestions(list);
          setOpen(list.length > 0);
          setActiveIndex(-1);
          setNoResults(list.length === 0);
          setPlacesError(null);
        })
        .catch(() => {
          if (cancelled) return;
          setSuggestions([]);
          setOpen(false);
          setNoResults(false);
          setPlacesError(
            "Location suggestions are unavailable right now. You can still type the location manually.",
          );
        })
        .finally(() => {
          if (!cancelled) setLoadingSuggestions(false);
        });
    }, SUGGEST_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      setLoadingSuggestions(false);
    };
  }, [value, placesApi]);

  /* Close the dropdown on outside clicks. */
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const selectSuggestion = async (suggestion: PlaceSuggestion) => {
    setOpen(false);
    setSuggestions([]);
    if (!placesApi) return;
    try {
      const place = await placesApi.resolve(suggestion);
      setSelected(place);
      setNoResults(false);
      onPlaceSelected?.(place);
      const { locationDisplayName } = await import("@/lib/places/geoapify");
      onChange(locationDisplayName(place));
    } catch {
      setPlacesError(
        "That place could not be resolved. You can still type the location manually.",
      );
    }
  };

  const manualEdit = (v: string) => {
    onChange(v);
    if (selected) {
      setSelected(null);
      onPlaceSelected?.(null);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      const s = suggestions[activeIndex];
      if (s) void selectSuggestion(s);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showHint =
    error ??
    placesError ??
    (placesApi === null
      ? hint
      : placesApi.configured
        ? noResults
          ? "No matching places yet - keep typing or enter the address manually."
          : selected
            ? undefined
            : hint ?? "Pick a suggestion, or type the address manually"
        : "Location suggestions are not configured - enter the location manually");

  return (
    <div ref={boxRef} className="relative w-full">
      <label
        htmlFor={listId}
        className="mb-1.5 block font-display text-sm font-semibold text-ink"
      >
        {label}
      </label>
      <input
        id={listId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${listId}-listbox`}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => manualEdit(e.target.value)}
        onFocus={() => {
          if (suggestions.length > 0) setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "w-full bg-surface text-ink placeholder:text-ink-muted/60",
          "border rounded-lg",
          "focus:outline-none",
          "h-11 px-3.5 text-[15px]",
          error ? "border-error" : "border-border-strong",
        )}
      />
      {loadingSuggestions && (
        <span
          className="absolute right-3 top-[38px] h-3 w-3 animate-spin rounded-full border-2 border-accent/40 border-t-accent-strong"
          aria-hidden="true"
        />
      )}

      {open && suggestions.length > 0 && (
        <ul
          id={`${listId}-listbox`}
          role="listbox"
          aria-label="Location suggestions"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-xl border border-border bg-surface py-1 shadow-card"
        >
          {suggestions.map((s, i) => (
            <li key={s.placeId} role="option" aria-selected={i === activeIndex}>
              <button
                type="button"
                onClick={() => void selectSuggestion(s)}
                onMouseEnter={() => setActiveIndex(i)}
                className={cn(
                  "flex w-full flex-col items-start gap-0.5 px-3.5 py-2 text-left",
                  i === activeIndex ? "bg-accent-soft/60" : "bg-transparent",
                )}
              >
                <span className="text-[14px] font-semibold leading-snug text-ink">
                  {s.mainText}
                </span>
                <span className="text-[12px] leading-snug text-ink-muted">
                  {s.secondaryText}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-muted">
          <Badge tone="success">Geoapify place</Badge>
          <span className="num">
            {selected.lat !== undefined && selected.lng !== undefined
              ? `${selected.lat.toFixed(5)}, ${selected.lng.toFixed(5)}`
              : selected.placeId}
          </span>
        </p>
      )}

      {showHint && (
        <p
          className={cn(
            "mt-1.5 text-[13px]",
            error ? "font-medium text-error" : "text-ink-muted",
          )}
        >
          {showHint}
        </p>
      )}
    </div>
  );
}
