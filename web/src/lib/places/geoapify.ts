import { GEOAPIFY_API_KEY } from "@/lib/config";

/**
 * Geoapify Address Autocomplete integration
 * (https://apidocs.geoapify.com - Geocoding Autocomplete API).
 *
 * Replaces the former Google Places Autocomplete provider (Google
 * Cloud billing was the blocker). The key is browser-side by design:
 * create it in the Geoapify dashboard and restrict it to your HTTP
 * referrers there. No key configured? Suggestions are simply
 * unavailable and the location field stays a manual input - nothing
 * breaks.
 *
 * The autocomplete response (GeoJSON FeatureCollection, default
 * format) already carries everything a selection needs - formatted
 * address, name, coordinates, place_id - so there is deliberately no
 * second "place details" round-trip: the full result is retained on
 * each suggestion and resolved locally. The fixture in
 * geoapify.test.ts is a real captured response.
 */

/** Relevant Geoapify metadata retained with a selection. */
export interface PlaceMetadata {
  /** What the result is (amenity, building, street, city, ...). */
  resultType?: string;
  /** Geoapify place category (e.g. "education.university"). */
  category?: string;
  /** Match confidence, 0..1. */
  confidence?: number;
  /** How the text matched (full_match, match_by_street, ...). */
  matchType?: string;
  /** Data source (e.g. "openstreetmap"). */
  datasource?: string;
  /** Attribution required by the data source license. */
  attribution?: string;
  /** Timezone name of the location. */
  timezone?: string;
}

export interface PlaceSuggestion {
  /** Human-readable one-line text (Geoapify "formatted"). */
  text: string;
  /** Main line (venue name, or street + house number). */
  mainText: string;
  /** Secondary line (the remaining address parts). */
  secondaryText: string;
  placeId: string;
  /** The complete Geoapify result, retained for the selection phase. */
  geoapify: GeoapifyResult;
}

export interface SelectedPlace {
  /** Venue or establishment name, when the result is one. */
  name?: string;
  /** The complete formatted address returned by Geoapify. */
  formattedAddress: string;
  placeId: string;
  lat?: number;
  lng?: number;
  /** Relevant Geoapify result metadata. */
  metadata?: PlaceMetadata;
}

/** Geoapify autocomplete result (GeoJSON feature "properties"). */
interface GeoapifyResult {
  name?: string;
  formatted?: string;
  place_id?: string;
  lat?: number | string;
  lon?: number | string;
  address_line1?: string;
  address_line2?: string;
  result_type?: string;
  category?: string;
  timezone?: { name?: string };
  rank?: { confidence?: number; match_type?: string };
  datasource?: { sourcename?: string; attribution?: string };
}

/** The display string stored in the event's location field. */
export function locationDisplayName(place: SelectedPlace): string {
  if (place.name && place.formattedAddress) {
    const a = place.name.toLowerCase().trim();
    const b = place.formattedAddress.toLowerCase().trim();
    return a === b || b.startsWith(a + ",")
      ? place.formattedAddress
      : `${place.name}, ${place.formattedAddress}`;
  }
  return place.formattedAddress || place.name || "";
}

/** True when a Geoapify API key is configured at build time. */
export function placesConfigured(): boolean {
  return Boolean(GEOAPIFY_API_KEY);
}

function toSuggestion(p: GeoapifyResult): PlaceSuggestion | null {
  const text = typeof p.formatted === "string" ? p.formatted : "";
  const main = typeof p.address_line1 === "string" ? p.address_line1 : text;
  if (!text || !main || typeof p.place_id !== "string") return null;
  return {
    text,
    mainText: main,
    secondaryText:
      typeof p.address_line2 === "string" ? p.address_line2 : "",
    placeId: p.place_id,
    geoapify: p,
  };
}

/**
 * Fetch autocomplete suggestions for the user's input. Bounded by an
 * 8s abort signal. Rejects on network / HTTP errors (401 invalid key,
 * 402 quota exceeded, 429 rate limited, 5xx) and on unexpected
 * response shapes - the caller degrades to the manual input, never
 * crashes and never fabricates results.
 */
export async function fetchPlaceSuggestions(
  input: string,
): Promise<PlaceSuggestion[]> {
  if (!GEOAPIFY_API_KEY) {
    throw new Error("No Geoapify API key configured.");
  }
  const q = input.trim();
  if (q.length < 2) return [];
  const url =
    "https://api.geoapify.com/v1/geocode/autocomplete" +
    `?text=${encodeURIComponent(q)}` +
    "&limit=5" +
    `&apiKey=${encodeURIComponent(GEOAPIFY_API_KEY)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Geoapify autocomplete failed (HTTP ${res.status}).`);
  }
  const body: unknown = await res.json();
  const features = (body as { features?: unknown }).features;
  if (!Array.isArray(features)) {
    throw new Error("Geoapify autocomplete returned an unexpected response.");
  }
  return features
    .map(
      (f) =>
        (f as { properties?: unknown }).properties as
          | GeoapifyResult
          | undefined,
    )
    .filter((p): p is GeoapifyResult => Boolean(p))
    .map(toSuggestion)
    .filter((s): s is PlaceSuggestion => s !== null);
}

/**
 * Resolve the selected suggestion into the place retained with the
 * event: formatted address, venue name, place ID, coordinates and the
 * relevant Geoapify metadata. Pure mapping over the result retained on
 * the suggestion - no second network call.
 */
export function resolveSelectedPlace(
  suggestion: PlaceSuggestion,
): SelectedPlace {
  const p = suggestion.geoapify;
  const lat = p.lat !== undefined ? Number(p.lat) : undefined;
  const lng = p.lon !== undefined ? Number(p.lon) : undefined;
  return {
    name: p.name,
    formattedAddress: suggestion.text,
    placeId: suggestion.placeId,
    lat: lat !== undefined && Number.isFinite(lat) ? lat : undefined,
    lng: lng !== undefined && Number.isFinite(lng) ? lng : undefined,
    metadata: {
      resultType: p.result_type,
      category: p.category,
      confidence: p.rank?.confidence,
      matchType: p.rank?.match_type,
      datasource: p.datasource?.sourcename,
      attribution: p.datasource?.attribution,
      timezone: p.timezone?.name,
    },
  };
}
