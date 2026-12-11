import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { GOOGLE_MAPS_API_KEY } from "@/lib/config";

/**
 * Google Places Autocomplete (Places API New) integration.
 *
 * Uses the current Google surface - `AutocompleteSuggestion.fetchAutocompleteSuggestions`
 * from the Maps JavaScript API "places" library (the legacy
 * google.maps.places.Autocomplete widget is deprecated since March 2025
 * and unavailable to new projects, so it is deliberately NOT used).
 *
 * Billing-relevant notes for the owner (also in web/README.md):
 *  - the key is browser-side by design: VITE_GOOGLE_MAPS_API_KEY, with
 *    HTTP referrer restrictions in Google Cloud and only the Maps
 *    JavaScript API + Places API (New) enabled;
 *  - no key configured? Suggestions are simply unavailable and the
 *    location field stays a manual input - nothing breaks.
 */

export interface PlaceSuggestion {
  /** Human-readable one-line text ("Bayero University Kano, Gwarzo Rd, …"). */
  text: string;
  /** Main line (usually the venue name). */
  mainText: string;
  /** Secondary line (address part). */
  secondaryText: string;
  placeId: string;
}

export interface SelectedPlace {
  /** Venue or establishment name, when the result is one. */
  name?: string;
  /** The complete formatted address returned by Google. */
  formattedAddress: string;
  placeId: string;
  lat?: number;
  lng?: number;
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

let loaderPromise: Promise<google.maps.PlacesLibrary> | null = null;

/** True when a Google Maps API key is configured at build time. */
export function placesConfigured(): boolean {
  return Boolean(GOOGLE_MAPS_API_KEY);
}

/**
 * Load (once) and return the new Places library, via the loader's
 * functional API (setOptions + importLibrary). Rejects on network /
 * API errors - callers degrade to the manual input, never crash.
 */
export function loadPlacesLibrary(): Promise<google.maps.PlacesLibrary> {
  if (!GOOGLE_MAPS_API_KEY) {
    return Promise.reject(new Error("No Google Maps API key configured."));
  }
  const start = (): Promise<google.maps.PlacesLibrary> => {
    setOptions({ key: GOOGLE_MAPS_API_KEY, v: "weekly" });
    return importLibrary("places");
  };
  loaderPromise ??= start().catch((err: unknown) => {
    loaderPromise = null; /* allow a retry on transient load failures */
    throw err;
  });
  return loaderPromise;
}

/**
 * Fetch autocomplete suggestions for the user's input. Pure wrapper
 * around the Places API (New) data call.
 */
export async function fetchPlaceSuggestions(
  input: string,
): Promise<PlaceSuggestion[]> {
  const places = await loadPlacesLibrary();
  const token = new places.AutocompleteSessionToken();
  const { suggestions } =
    await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input,
      sessionToken: token,
    });
  return suggestions
    .map((s) => s.placePrediction)
    .filter((p): p is google.maps.places.PlacePrediction => Boolean(p))
    .map((p) => ({
      text: p.text.toString(),
      mainText: p.mainText ? p.mainText.toString() : p.text.toString(),
      secondaryText: p.secondaryText ? p.secondaryText.toString() : "",
      placeId: p.placeId,
    }));
}

/**
 * Resolve the full place details for a selected suggestion: the
 * complete formatted address, the venue name, the place ID and the
 * coordinates where available.
 */
export async function resolveSelectedPlace(
  placeId: string,
): Promise<SelectedPlace> {
  const places = await loadPlacesLibrary();
  const place = new places.Place({ id: placeId });
  await place.fetchFields({
    fields: ["id", "displayName", "formattedAddress", "location"],
  });
  const location = place.location;
  return {
    name: place.displayName || undefined,
    formattedAddress: place.formattedAddress ?? "",
    placeId: place.id ?? placeId,
    lat: location?.lat(),
    lng: location?.lng(),
  };
}
