import { useMemo } from "react";
import { AppFrame } from "./components/AppFrame";
import { Dialog } from "./components/Dialog";
import { Hero } from "./components/Hero";
import { ListingDetails } from "./components/ListingDetails";
import { ListingForm } from "./components/ListingForm";
import { NetworkNotice } from "./components/NetworkNotice";
import { Workspace } from "./components/Workspace";
import { useBoard } from "./hooks/useBoard";
import { useBoardView } from "./hooks/useBoardView";
import { boardDescription, selectOffers } from "./lib/board";
import type { ActiveDialogProps } from "./types";

/** Provides board data and composes the page's independent UI regions. */
export function App() {
  const state = useBoard();
  const view = useBoardView(state.refresh, Boolean(state.board));
  const offers = useMemo(
    () => selectOffers(state.board?.offers ?? [], view.page, view.area, view.category),
    [state.board, view.area, view.category, view.page],
  );
  const description = boardDescription(view.page, state, offers.length);

  return (
    <AppFrame
      page={view.page}
      dialog={<ActiveDialog
        dialog={view.dialog}
        board={state.board}
        onClose={view.close}
        onComplete={view.complete}
      />}
    >
      <div id="notice" role="status" aria-live="polite">
        <NetworkNotice error={state.error} message={view.notice} onRetry={() => void state.refresh()} />
      </div>
      <Hero onPost={() => view.setDialog({ kind: "new" })} disabled={!state.board} hidden={view.page !== "board"} />
      <Workspace
        board={state.board}
        error={state.error}
        page={view.page}
        offers={offers}
        area={view.area}
        category={view.category}
        loading={state.loading}
        description={description}
        onArea={view.setArea}
        onCategory={view.setCategory}
        onReset={() => { view.setArea(""); view.setCategory(""); }}
        onPost={() => view.setDialog({ kind: "new" })}
        onSelect={(offer) => view.setDialog({ kind: "details", offer })}
      />
    </AppFrame>
  );
}

function ActiveDialog({
  dialog,
  board,
  onClose,
  onComplete,
}: ActiveDialogProps) {
  const title = dialog?.kind === "new"
    ? "Post surplus food"
    : dialog?.kind === "details"
      ? dialog.offer.title
      : "";
  return (
    <Dialog title={title} open={dialog !== null} onClose={onClose}>
      {dialog?.kind === "new" && board && (
        <ListingForm board={board} onComplete={(message) => void onComplete(message)} />
      )}
      {dialog?.kind === "details" && (
        <ListingDetails
          offer={dialog.offer}
          onComplete={(message) => void onComplete(message)}
        />
      )}
    </Dialog>
  );
}
