import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/config", () => ({ GEOAPIFY_API_KEY: "test-key" }));

import {
  fetchPlaceSuggestions,
  locationDisplayName,
  placesConfigured,
  resolveSelectedPlace,
} from "@/lib/places/geoapify";

/**
 * Geoapify Geocoding Autocomplete provider. The fixtures below are
 * captured VERBATIM from the live API (query "Bayero University Kano",
 * 2026-12-12) - including the real HTTP 401 error body for an invalid
 * key - so the mapping stays pinned to the actual wire shape
 * (GeoJSON FeatureCollection: results live in features[].properties,
 * lat/lon are numbers).
 */

const BUK_PROPERTIES = {
  datasource: {
    sourcename: "openstreetmap",
    attribution: "© OpenStreetMap contributors",
    license: "Open Database License",
    url: "https://www.openstreetmap.org/copyright",
  },
  name: "Bayero University Kano",
  country: "Nigeria",
  country_code: "ng",
  state: "Kano State",
  city: "Rijiyar Zaki",
  street: "Rabiu Sulaiman Bichi Street",
  lon: 8.4269721,
  lat: 11.970334,
  formatted:
    "Bayero University Kano, Rabiu Sulaiman Bichi Street, Rijiyar Zaki, KN, Nigeria",
  address_line1: "Bayero University Kano",
  address_line2: "Rabiu Sulaiman Bichi Street, Rijiyar Zaki, KN, Nigeria",
  category: "education.university",
  timezone: { name: "Africa/Lagos" },
  rank: { importance: 0.387, confidence: 1, match_type: "full_match" },
  result_type: "amenity",
  place_id:
    "51e09b4b169cda204059cb64389ecff02740f00102f901d6c3ff1000000000c0020192031642617965726f20556e6976657273697479204b616e6f",
};

const BUK_FEATURE = {
  type: "Feature",
  properties: BUK_PROPERTIES,
  geometry: { type: "Point", coordinates: [8.4269721, 11.970334] },
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const fetchMock = vi.fn();

describe("geoapify fetchPlaceSuggestions", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("reports configured when a key is set", () => {
    expect(placesConfigured()).toBe(true);
  });

  it("builds the documented request and maps the real response shape", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ type: "FeatureCollection", features: [BUK_FEATURE] }),
    );

    const list = await fetchPlaceSuggestions("Bayero University Kano");

    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      text: "Bayero University Kano, Rabiu Sulaiman Bichi Street, Rijiyar Zaki, KN, Nigeria",
      mainText: "Bayero University Kano",
      secondaryText:
        "Rabiu Sulaiman Bichi Street, Rijiyar Zaki, KN, Nigeria",
      placeId: BUK_PROPERTIES.place_id,
    });

    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://api.geoapify.com/v1/geocode/autocomplete",
    );
    expect(url.searchParams.get("text")).toBe("Bayero University Kano");
    expect(url.searchParams.get("apiKey")).toBe("test-key");
    expect(url.searchParams.get("limit")).toBe("5");
  });

  it("skips the API entirely for too-short input", async () => {
    const list = await fetchPlaceSuggestions("K");
    expect(list).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces the real invalid-key rejection (HTTP 401)", async () => {
    /* Body captured verbatim from the live API. */
    fetchMock.mockResolvedValue(
      jsonResponse(
        { statusCode: 401, error: "Unauthorized", message: "Invalid apiKey" },
        401,
      ),
    );
    await expect(fetchPlaceSuggestions("Kano")).rejects.toThrow(
      "Geoapify autocomplete failed (HTTP 401).",
    );
  });

  it("rejects an unexpected response shape instead of inventing results", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ results: "not-an-array" }));
    await expect(fetchPlaceSuggestions("Kano")).rejects.toThrow(
      "unexpected response",
    );
  });
});

describe("geoapify resolveSelectedPlace", () => {
  it("captures address, name, coordinates and the relevant metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ type: "FeatureCollection", features: [BUK_FEATURE] }),
      ),
    );
    const [suggestion] = await fetchPlaceSuggestions(
      "Bayero University Kano",
    );

    const place = resolveSelectedPlace(suggestion!);

    expect(place.formattedAddress).toBe(
      "Bayero University Kano, Rabiu Sulaiman Bichi Street, Rijiyar Zaki, KN, Nigeria",
    );
    expect(place.name).toBe("Bayero University Kano");
    expect(place.placeId).toBe(BUK_PROPERTIES.place_id);
    expect(place.lat).toBeCloseTo(11.970334);
    expect(place.lng).toBeCloseTo(8.4269721);
    expect(place.metadata).toMatchObject({
      resultType: "amenity",
      category: "education.university",
      confidence: 1,
      matchType: "full_match",
      datasource: "openstreetmap",
      attribution: "© OpenStreetMap contributors",
      timezone: "Africa/Lagos",
    });
  });

  it("still resolves coordinates when the encoder sent them as strings", () => {
    const place = resolveSelectedPlace({
      text: "Gwarzo Rd, Kano, Nigeria",
      mainText: "Gwarzo Rd",
      secondaryText: "Kano, Nigeria",
      placeId: "place-str",
      geoapify: {
        name: "Gwarzo Rd",
        formatted: "Gwarzo Rd, Kano, Nigeria",
        place_id: "place-str",
        lat: "11.970334",
        lon: "8.4269721",
      },
    });
    expect(place.lat).toBeCloseTo(11.970334);
    expect(place.lng).toBeCloseTo(8.4269721);
  });

  it("keeps the saved display name deduped", () => {
    /* The venue name already prefixes Geoapify's formatted address. */
    expect(
      locationDisplayName({
        name: "Bayero University Kano",
        formattedAddress:
          "Bayero University Kano, Rabiu Sulaiman Bichi Street, Rijiyar Zaki, KN, Nigeria",
        placeId: "p1",
      }),
    ).toBe("Bayero University Kano, Rabiu Sulaiman Bichi Street, Rijiyar Zaki, KN, Nigeria");
    /* A name that is not part of the address is kept in front of it. */
    expect(
      locationDisplayName({
        name: "Ado Bayero Mall",
        formattedAddress: "Kano, Nigeria",
        placeId: "p2",
      }),
    ).toBe("Ado Bayero Mall, Kano, Nigeria");
  });
});
