import type { BoardContentProps, BoardPage } from "../types";
import { emptyDescription, emptyTitle } from "../lib/board";
import { EmptyState } from "./EmptyState";
import { ImpactPanel } from "./ImpactPanel";
import { ListingCard } from "./ListingCard";

/** Renders board results, impact figures, loading messages, and empty states. */
export function BoardContent({
  board,
  error,
  page,
  offers,
  area,
  category,
  onReset,
  onPost,
  onSelect,
}: BoardContentProps) {
  if (!board) return <p>{error ? "Waiting for the board to connect." : "Loading available pickups…"}</p>;
  if (page === "impact") {
    return <ImpactPanel community={board.impact.community} sample={board.impact.sample} />;
  }
  if (offers.length) {
    return (
      <div className="grid">
        {offers.map((offer) => (
          <ListingCard key={offer.id} offer={offer} page={page} onSelect={onSelect} />
        ))}
      </div>
    );
  }
  return (
    <EmptyState
      title={emptyTitle(page, Boolean(area || category))}
      description={emptyDescription(page, Boolean(area || category))}
      action={emptyAction(page, Boolean(area || category), onReset, onPost)}
    />
  );
}

function emptyAction(
  page: BoardPage,
  filtered: boolean,
  onReset: () => void,
  onPost: () => void,
) {
  if (page === "pickups") {
    return (
      <button className="text-btn" type="button" onClick={() => { window.location.hash = "board"; }}>
        Browse rescue board
      </button>
    );
  }
  return (
    <button className="text-btn" type="button" onClick={filtered ? onReset : onPost}>
      {filtered ? "Clear filters" : "Post surplus food"}
    </button>
  );
}
