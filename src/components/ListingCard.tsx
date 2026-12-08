import type { ListingCardProps } from "../types";
import { stateLabel, timeLabel } from "../lib/format";
import bakeryArtwork from "../../public/assets/art/bakery.webp";
import mealsArtwork from "../../public/assets/art/meals.webp";
import produceArtwork from "../../public/assets/art/produce.webp";

const artwork = {
  Bakery: bakeryArtwork,
  "Prepared meals": mealsArtwork,
  Produce: produceArtwork,
} as const;

/** Renders a public or personal listing with its existing visual treatment. */
export function ListingCard({ offer, page, onSelect }: ListingCardProps) {
  return (
    <article className="pickup">
      <ListingPhoto offer={offer} />
      <ListingCopy offer={offer} page={page} />
      <ListingFooter offer={offer} onSelect={onSelect} />
    </article>
  );
}

function ListingPhoto({ offer }: { offer: ListingCardProps["offer"] }) {
  const timed = offer.state === "open" || offer.state === "reserved";
  const stamp = timed
    ? timeLabel(offer.deadline - Date.now() / 1000)
    : stateLabel(offer);
  return (
    <div className="plate">
      <img src={artwork[offer.category]} alt="" width={640} height={235} />
      <span>{stamp}</span>
    </div>
  );
}

function ListingCopy({
  offer,
  page,
}: Pick<ListingCardProps, "offer" | "page">) {
  const category = [
    offer.category,
    ...(offer.sample ? ["Demo"] : []),
    ...(page === "pickups"
      ? [offer.mine ? "Your listing" : "Your pickup", stateLabel(offer)]
      : []),
  ].join(" · ");
  return (
    <div className="card-copy">
      <p className="type">{category}</p>
      <h3>{offer.title}</h3>
      <p className="donor">{offer.donor} <span>·</span> {offer.area}</p>
    </div>
  );
}

function ListingFooter({
  offer,
  onSelect,
}: Pick<ListingCardProps, "offer" | "onSelect">) {
  return (
    <div className="card-foot">
      <span className="portion">{offer.portions} portions</span>
      <button
        type="button"
        className="link-btn"
        data-offer={offer.id}
        aria-label={`View pickup for ${offer.title}`}
        onClick={() => onSelect(offer)}
      >
        View pickup
      </button>
    </div>
  );
}
