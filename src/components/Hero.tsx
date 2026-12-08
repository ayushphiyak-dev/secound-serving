import crateArtwork from "../../public/assets/art/crate.webp";
import type { HeroProps } from "../types";

/** Renders the introductory board callout without changing its layout. */
export function Hero({ onPost, disabled, hidden }: HeroProps) {
  return (
    <section id="hero" className="hero" aria-labelledby="headline" hidden={hidden}>
      <div className="hero-copy">
        <h1 id="headline">Good food,<br /><em>second chances.</em></h1>
        <p>Turn a spare-food message into a pickup for neighbours in Bengaluru.</p>
        <button type="button" className="primary" id="post" disabled={disabled} onClick={onPost}>
          <span aria-hidden="true">＋</span> Post surplus food
        </button>
      </div>
      <img src={crateArtwork} alt="" width="620" height="396" className="hero-art" />
    </section>
  );
}
