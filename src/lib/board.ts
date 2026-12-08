import type {
  Area,
  BoardOffer,
  BoardPage,
  Category,
} from "../types";
import type { BoardState } from "../hooks/useBoard";

/** Applies visibility, expiry, category, and neighbourhood rules to offers. */
export function selectOffers(
  offers: BoardOffer[],
  page: BoardPage,
  area: Area | "",
  category: Category | "",
): BoardOffer[] {
  if (page === "pickups") {
    return offers.filter((offer) => offer.mine || offer.claimed)
      .sort((left, right) => right.id - left.id);
  }
  return offers.filter((offer) =>
    offer.state === "open" &&
    offer.deadline > Date.now() / 1000 &&
    (!area || offer.area === area) &&
    (!category || offer.category === category),
  );
}

/** Chooses section helper text for each route and loading state. */
export function boardDescription(
  page: BoardPage,
  state: Pick<BoardState, "board" | "loading" | "error">,
  filteredCount: number,
): string {
  if (state.loading && !state.board) return "Loading available pickups…";
  if (state.error && !state.board) return "Waiting for the board to connect.";
  if (page === "impact") return "Portions count once a volunteer confirms the donor’s handover code.";
  if (page === "pickups") return "Listings you posted and pickups you reserved in this browser.";
  return `${filteredCount} available pickup${filteredCount === 1 ? "" : "s"} · Soonest closing first`;
}

/** Derives the friendly empty-state description from active filters. */
export function emptyDescription(page: BoardPage, filtered: boolean): string {
  if (page === "pickups") return "Reserve a pickup or post surplus food to see it here.";
  return filtered
    ? "Try a different area or food type."
    : "Share a surplus-food listing to open a pickup.";
}

/** Returns the empty-state heading for the current route. */
export function emptyTitle(page: BoardPage, filtered: boolean): string {
  if (page === "pickups") return "Your activity starts here";
  return filtered ? "No matching pickups" : "No open pickups yet";
}
