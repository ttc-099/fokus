// src/components/Study.tsx
// what holds a question or a result. on a phone it takes the whole screen, with a
// cross to leave and the progress beside it. on a wide screen it is part of the page

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { holdFocus, lockScroll } from "../services/focus";
import { usePhone } from "../services/screen";
import { IconClose } from "./icons";

interface Props {
  label: string;
  tone?: "pass";
  onClose: () => void;
  progress?: ReactNode;
  children: ReactNode;
}

const Study = ({ label, tone, onClose, progress, children }: Props) => {
  const phone = usePhone();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!phone) return;
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });
    const release = holdFocus(box.current, onClose);
    const unlock = lockScroll();
    return () => { release(); unlock(); };
    // the way out stays the same for as long as this is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);

  if (!phone) return <>{progress}{children}</>;
  // outside the page, so nothing of it can lie on top
  return createPortal(
    <div className={`study ${tone ?? ""}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
      <div className="study-bar">
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><IconClose size={24} /></button>
        {progress}
      </div>
      {children}
    </div>,
    document.body,
  );
};

export default Study;
