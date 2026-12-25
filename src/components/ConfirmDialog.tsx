// src/components/ConfirmDialog.tsx
// asks before something is deleted for good. cancel takes the focus, so a stray
// enter never deletes, and closing hands the focus back to the button that asked

import { useEffect, useId, useRef } from "react";
import { holdFocus, lockScroll } from "../services/focus";

interface Props {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const ConfirmDialog = ({ title, message, confirmLabel = "Delete", busy = false, onConfirm, onCancel }: Props) => {
  const card = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  // once the deletion runs there is nothing left to cancel. the page passes a new function on every render; the listener must not restart with it
  const leave = useRef(onCancel);
  useEffect(() => { leave.current = busy ? () => {} : onCancel; });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    const release = holdFocus(card.current, () => leave.current());
    const unlock = lockScroll();
    return () => {
      release();
      unlock();
      opener?.focus();
    };
  }, []);

  return (
    <div className="dialog-wrap">
      <div className="dialog-backdrop" aria-hidden="true" onClick={() => leave.current()} />
      <div className="dialog-card" role="alertdialog" aria-modal="true" ref={card}
           aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`}>
        <h2 className="title-medium" id={`${id}-title`}>{title}</h2>
        <p id={`${id}-message`}>{message}</p>
        <div className="dialog-actions">
          <button type="button" className="btn-ghost" ref={cancel} onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn-danger" onClick={onConfirm} disabled={busy}>
            {busy ? "Deleting..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
