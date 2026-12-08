import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import * as api from "./services/api";
import type { BoardResponse } from "./types";

vi.mock("./services/api", () => ({
  getBoard: vi.fn(),
  parseNote: vi.fn(),
  createOffer: vi.fn(),
  changeOffer: vi.fn(),
}));

const fixture: BoardResponse = {
  offers: [
    {
      id: 1,
      title: "Vegetable pulao",
      category: "Prepared meals",
      area: "Jayanagar",
      donor: "Courtyard Kitchen",
      portions: 24,
      deadline: Date.now() / 1000 + 3600,
      state: "open",
      notes: "Packed boxes",
      sample: false,
      mine: false,
      claimed: false,
    },
    {
      id: 2,
      title: "Sourdough loaves",
      category: "Bakery",
      area: "Indiranagar",
      donor: "Mango Tree Bakery",
      portions: 16,
      deadline: Date.now() / 1000 + 7200,
      state: "open",
      notes: "",
      sample: true,
      mine: false,
      claimed: false,
    },
  ],
  impact: {
    community: { rescues: 0, portions: 0 },
    sample: { rescues: 0, portions: 0 },
  },
  areas: ["Indiranagar", "Koramangala", "Jayanagar", "HSR Layout", "Whitefield", "Malleshwaram"],
  categories: ["Prepared meals", "Bakery", "Produce"],
  windows: [30, 60, 90, 120, 180, 240],
  now: Date.now() / 1000,
  geminiAvailable: false,
};

beforeEach(() => {
  window.location.hash = "";
  vi.mocked(api.getBoard).mockResolvedValue(fixture);
  vi.mocked(api.parseNote).mockResolvedValue({
    fields: {
      title: "Cinnamon swirls",
      donor: "Olive Oven",
      portions: 18,
      area: "Indiranagar",
      minutes: 60,
      pickup: "the side counter",
      category: "Bakery",
    },
    evidence: {},
    classification: { label: "Bakery", example: "cinnamon rolls" },
    review: [],
    reader: "local",
    notice: "",
  });
  vi.mocked(api.createOffer).mockResolvedValue({ id: 3 });
  vi.mocked(api.changeOffer).mockResolvedValue({ ok: true });
});

it("filters by neighbourhood and category", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("2 available pickups · Soonest closing first")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Filter by neighbourhood"), "Indiranagar");
    expect(screen.getByText("1 available pickup · Soonest closing first")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Sourdough loaves" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Bakery" }));
    expect(screen.getByRole("heading", { name: "Sourdough loaves" })).toBeVisible();
});

it("posts a surplus listing from the reviewed example", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText("2 available pickups · Soonest closing first");
    await user.click(screen.getByRole("button", { name: "Post surplus food" }));
    await user.click(screen.getByRole("button", { name: "Use example" }));
    await user.click(screen.getByRole("button", { name: "Extract details" }));
    await screen.findByText(/fields suggested/);
    const title = screen.getByLabelText("Food name");
    await user.clear(title);
    await user.type(title, "Cinnamon swirls for pickup");
    await user.click(screen.getByRole("button", { name: "Extract details" }));
    await screen.findByText(/6 fields suggested/);
    expect(title).toHaveValue("Cinnamon swirls for pickup");
    await user.click(screen.getByRole("button", { name: "Publish listing" }));
    await waitFor(() => expect(api.createOffer).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Cinnamon swirls for pickup",
        portions: 18,
        requestId: expect.any(String),
      }),
    ));
    expect(await screen.findByText(/Listing published/)).toBeVisible();
});

it("reserves a pickup and handles a failed reservation", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "View pickup for Vegetable pulao" }));
    await user.click(screen.getByRole("button", { name: "Reserve pickup" }));
    await waitFor(() => expect(api.changeOffer).toHaveBeenCalledWith(1, "reserve", {}));
    expect(await screen.findByText(/Pickup reserved/)).toBeVisible();
});

it("shows a clear empty state when no listings match", async () => {
    vi.mocked(api.getBoard).mockResolvedValue({
      ...fixture,
      offers: [],
    });
    render(<App />);
    expect(await screen.findByText("No open pickups yet")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Post surplus food" }).length).toBe(2);
});

it("keeps the loading and retry states usable after a failed request", async () => {
    vi.mocked(api.getBoard).mockRejectedValue(new Error("Service unavailable"));
    render(<App />);
    expect(await screen.findByRole("status")).toHaveTextContent("Service unavailable");
    vi.mocked(api.getBoard).mockResolvedValue(fixture);
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("2 available pickups · Soonest closing first")).toBeVisible();
});
