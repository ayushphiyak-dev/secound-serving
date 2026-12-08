import { useEffect, useRef } from "react";
import type { DialogProps } from "../types";

/** Wraps the native modal dialog while preserving keyboard and focus behavior. */
export function Dialog({ title, open, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      id="dialog"
      aria-labelledby="modal-title"
      onClose={onClose}
    >
      <div className="dialog-head">
        <h2 id="modal-title">{title}</h2>
        <button
          type="button"
          className="close"
          aria-label="Close dialog"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <div id="dialog-body">{children}</div>
    </dialog>
  );
}
