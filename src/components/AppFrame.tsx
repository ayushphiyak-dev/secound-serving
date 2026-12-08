import type { AppFrameProps, SiteHeaderProps } from "../types";

/** Provides the unchanged site header, main landmark, and footer layout. */
export function AppFrame({ children, dialog, page }: AppFrameProps) {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <SiteHeader page={page} />
      <main className="wrap" id="main" tabIndex={-1}>{children}</main>
      <SiteFooter />
      {dialog}
    </>
  );
}

function SiteHeader({ page }: SiteHeaderProps) {
  return (
    <header className="mast">
      <div className="wrap top">
        <a className="brand" href="#board" aria-label="Second Serving home">
          <span className="mark" aria-hidden="true">✳</span>Second Serving
        </a>
        <nav aria-label="Main">
          <a href="#board" aria-current={page === "board" ? "page" : undefined}>Rescue board</a>
          <a href="#pickups" aria-current={page === "pickups" ? "page" : undefined}>My activity</a>
          <a href="#impact" aria-current={page === "impact" ? "page" : undefined}>Impact</a>
        </nav>
        <span className="location"><span aria-hidden="true">◎</span> Bengaluru</span>
      </div>
    </header>
  );
}

function SiteFooter() {
  return (
    <footer className="wrap">
      <span>Second Serving</span>
      <span>Neighbourhood food rescue · Bengaluru</span>
    </footer>
  );
}
