// src/services/focus.ts
// what an open dialog, sheet or panel needs from the keyboard: escape leaves it,
// and tab goes round inside it instead of wandering onto the page behind

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";

export const focusables = (box: HTMLElement | null) =>
  box ? [...box.querySelectorAll<HTMLElement>(FOCUSABLE)] : [];

// listens until the returned function is called
export const holdFocus = (box: HTMLElement | null, onEscape: () => void) => {
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onEscape();
      return;
    }
    const items = focusables(box);
    if (e.key !== "Tab" || items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;
    const outside = !current || !box?.contains(current);
    if (outside || current === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
};

// the page behind a modal must not scroll. returns the way back
export const lockScroll = () => {
  const before = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => { document.body.style.overflow = before; };
};
