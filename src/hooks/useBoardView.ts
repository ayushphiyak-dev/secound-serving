import { useCallback, useEffect, useState } from "react";
import type { ActiveDialog, Area, BoardPage, Category } from "../types";

/** Manages board route, filter, dialog, and user feedback state. */
export function useBoardView(refresh: () => Promise<void>, hasBoard: boolean) {
  const [page, setPage] = useState<BoardPage>(routePage);
  const [area, setArea] = useState<Area | "">("");
  const [category, setCategory] = useState<Category | "">("");
  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const [notice, setNotice] = useState("");

  const navigate = useCallback(() => {
    setPage(routePage());
    setNotice("");
    document.getElementById("main")?.focus({ preventScroll: true });
    void refresh();
  }, [refresh]);

  useEffect(() => {
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [navigate]);

  const complete = useCallback(async (message: string) => {
    setNotice(message);
    setDialog(null);
    await refresh();
  }, [refresh]);
  const close = useCallback(() => {
    setDialog(null);
    if (hasBoard) void refresh();
  }, [hasBoard, refresh]);

  return {
    page,
    area,
    category,
    dialog,
    notice,
    setArea,
    setCategory,
    setDialog,
    complete,
    close,
  };
}

function routePage(): BoardPage {
  const hash = window.location.hash.slice(1);
  return hash === "pickups" || hash === "impact" ? hash : "board";
}
