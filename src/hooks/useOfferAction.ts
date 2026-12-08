import { useState } from "react";
import { changeOffer } from "../services/api";
import type { BoardOffer, OfferAction } from "../types";

/** Performs a listing transition and exposes pending and error state. */
export function useOfferAction(
  offer: BoardOffer,
  onComplete: (message: string) => void,
) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function mutate(action: OfferAction, success: string, code?: string) {
    setBusy(true);
    try {
      await changeOffer(offer.id, action, code ? { code } : {});
      onComplete(success);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "The pickup could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  return { message, busy, setMessage, mutate };
}
