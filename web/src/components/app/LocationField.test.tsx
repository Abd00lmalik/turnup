import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocationField } from "@/components/app/LocationField";
import type { SelectedPlace } from "@/lib/places/geoapify";

/**
 * Geoapify autocomplete field: typing shows real suggestions,
 * selecting one populates the field with the complete formatted
 * address (and captures place ID + coordinates + Geoapify metadata),
 * manual typing always remains possible, and every API failure
 * degrades to the manual input instead of breaking.
 *
 * The places module is mocked at its function surface; the component
 * logic (debounce, keyboard nav, fallbacks) is fully exercised.
 */

const fetchPlaceSuggestions = vi.fn();
const resolveSelectedPlace = vi.fn();
vi.mock("@/lib/places/geoapify", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/places/geoapify")>();
  return {
    ...actual,
    placesConfigured: () => true,
    fetchPlaceSuggestions: (...a: unknown[]) => fetchPlaceSuggestions(...a),
    resolveSelectedPlace: (...a: unknown[]) => resolveSelectedPlace(...a),
  };
});

const place = (over: Partial<SelectedPlace>): SelectedPlace => ({
  name: "Bayero University Kano",
  formattedAddress: "Gwarzo Rd, Kano, Nigeria",
  placeId: "place-1",
  lat: 11.98,
  lng: 8.47,
  ...over,
});

beforeEach(() => {
  fetchPlaceSuggestions.mockReset();
  resolveSelectedPlace.mockReset();
});

/** Controlled-input harness: the parent state updates like real pages. */
function Harness(props: {
  onChange?: (v: string) => void;
  onPlaceSelected?: (p: SelectedPlace | null) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <LocationField
      value={value}
      onChange={(v) => {
        setValue(v);
        props.onChange?.(v);
      }}
      onPlaceSelected={props.onPlaceSelected}
    />
  );
}

describe("LocationField (Geoapify autocomplete)", () => {
  it("shows Geoapify suggestions while typing", async () => {
    fetchPlaceSuggestions.mockResolvedValue([
      {
        text: "Bayero University Kano, Gwarzo Rd",
        mainText: "Bayero University Kano",
        secondaryText: "Gwarzo Rd, Kano, Nigeria",
        placeId: "place-1",
      },
    ]);
    render(<Harness />);

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Bayero Uni" } });

    /* debounced fetch (350ms debounce, real timers) */
    const option = await screen.findByRole("option", {}, { timeout: 3000 });
    expect(option).toHaveTextContent("Bayero University Kano");
    expect(fetchPlaceSuggestions).toHaveBeenCalledWith("Bayero Uni");
  });

  it("populates the complete formatted address when a suggestion is selected", async () => {
    fetchPlaceSuggestions.mockResolvedValue([
      {
        text: "Bayero University Kano, Gwarzo Rd",
        mainText: "Bayero University Kano",
        secondaryText: "Gwarzo Rd, Kano, Nigeria",
        placeId: "place-1",
      },
    ]);
    const onChange = vi.fn();
    const onPlace = vi.fn();
    resolveSelectedPlace.mockResolvedValue(place({}));

    render(<Harness onChange={onChange} onPlaceSelected={onPlace} />);

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Bayero" },
    });
    /* the clickable target is the button inside the option row */
    fireEvent.click(
      await screen.findByText("Bayero University Kano", {}, { timeout: 3000 }),
    );

    /* the venue name + full address, exactly what gets saved */
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(
        "Bayero University Kano, Gwarzo Rd, Kano, Nigeria",
      ),
    );
    expect(onPlace).toHaveBeenCalledWith(
      expect.objectContaining({ placeId: "place-1", lat: 11.98, lng: 8.47 }),
    );
  });

  it("keeps manual entry working (typing without selecting still updates the value)", async () => {
    const onChange = vi.fn();
    fetchPlaceSuggestions.mockResolvedValue([]);

    render(<Harness onChange={onChange} />);

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "My private venue" },
    });
    expect(onChange).toHaveBeenCalledWith("My private venue");
  });

  it("shows an explicit empty-result hint when the search finds nothing", async () => {
    fetchPlaceSuggestions.mockResolvedValue([]);
    render(<Harness />);

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Xyzzy nowhere place" },
    });

    await screen.findByText(/no matching places yet/i, {}, { timeout: 3000 });
  });

  it("degrades to manual input with a clear hint when the API fails", async () => {
    fetchPlaceSuggestions.mockRejectedValue(new Error("network down"))
    render(<Harness />);

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Somewhere" },
    });

    await screen.findByText(/suggestions are unavailable right now/i, {}, { timeout: 3000 });
  });

  it("supports keyboard navigation through the suggestions", async () => {
    fetchPlaceSuggestions.mockResolvedValue([
      {
        text: "Ado Bayero Mall, Kano",
        mainText: "Ado Bayero Mall",
        secondaryText: "Kano, Nigeria",
        placeId: "place-mall",
      },
      {
        text: "Airport Road",
        mainText: "Airport Road",
        secondaryText: "Kano",
        placeId: "place-air",
      },
    ]);
    const onChange = vi.fn();
    resolveSelectedPlace.mockResolvedValue(
      place({ name: "Ado Bayero Mall", formattedAddress: "Kano, Nigeria" }),
    );
    render(<Harness onChange={onChange} />);

    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Ado" } });

    const list = await screen.findByRole("listbox", {}, { timeout: 3000 });
    expect(list).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenCalledWith("Ado Bayero Mall, Kano, Nigeria");
  });
});
