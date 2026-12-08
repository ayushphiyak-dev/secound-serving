import type { BoardOffer } from "../types";

/** Formats remaining pickup time as shown on listing cards. */
export function timeLabel(seconds: number): string {
  const minutes = Math.max(0, Math.ceil(seconds / 60));
  return minutes ? `${minutes} min left` : "Window ended";
}

/** Formats a deadline using the board's Bengaluru-local convention. */
export function pickupDeadline(deadline: number): string {
  return `${new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(deadline * 1000)} IST`;
}

/** Returns the state label used in the activity view. */
export function stateLabel(offer: BoardOffer): string {
  return offer.state.charAt(0).toUpperCase() + offer.state.slice(1);
}
