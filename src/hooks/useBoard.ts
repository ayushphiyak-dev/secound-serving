import { useCallback, useEffect, useRef, useState } from "react";
import { getBoard } from "../services/api";
import type { BoardResponse } from "../types";

export interface BoardState {
  board: BoardResponse | null;
  error: string;
  loading: boolean;
  refresh: () => Promise<void>;
}

/** Owns initial loading and periodic refreshes of board state. */
export function useBoard(): BoardState {
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++sequence.current;
    try {
      const result = await getBoard();
      if (requestId !== sequence.current) return;
      setBoard(result);
      setError("");
    } catch (reason) {
      if (requestId !== sequence.current) return;
      setError(reason instanceof Error ? reason.message : "The board could not be loaded.");
    } finally {
      if (requestId === sequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30_000);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      sequence.current += 1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { board, error, loading, refresh };
}
