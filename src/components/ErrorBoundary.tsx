import { Component, type ReactNode } from "react";
import type { ErrorBoundaryProps, ErrorBoundaryState } from "../types";

/** Provides an accessible recovery state for unexpected React rendering errors. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <main className="wrap" role="alert">
          <section className="empty">
            <h1>The board could not be displayed.</h1>
            <p>Reload the page to try again.</p>
            <button className="text-btn" onClick={() => window.location.reload()}>
              Reload board
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
