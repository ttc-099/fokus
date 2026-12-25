// src/components/MobileMenu.tsx
// the app bar, and on a phone the menu sheet. the bar carries the brand and
// the account at every width. below 860px the drawer is gone, so the menu
// button opens the same list in a modal bottom sheet: while open, focus stays
// inside it, the backdrop is not a tab stop, and closing returns focus to the button.

import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../services/api";
import { IconMenu, IconClose } from "./icons";
import { SideAccount, SideNav } from "./Sidebar";

const FOCUSABLE = "a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex='-1'])";

const MobileMenu = () => {
  const location = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLElement>(null);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) menuButton.current?.focus();
  };

  // any navigation closes the sheet, so it never floats over a new page
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // while open: trap tab inside the sheet, escape closes, the page must not scroll behind
  useEffect(() => {
    if (!open) return;
    const first = sheet.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        return;
      }
      if (e.key !== "Tab" || !sheet.current) return;
      const items = [...sheet.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const current = document.activeElement as HTMLElement | null;
      if (!current || !sheet.current.contains(current)) {
        e.preventDefault();
        items[0].focus();
        return;
      }
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (current === edge) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <header className="topbar">
        <button
          type="button"
          className="icon-btn menu-btn"
          aria-label="Open the menu"
          aria-expanded={open}
          aria-controls="mobile-menu-sheet"
          ref={menuButton}
          onClick={() => setOpen(true)}
        >
          <IconMenu size={22} />
        </button>
        <span className="brand">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span className="brand-name">FOKUS</span>
        </span>
        {user && (
          <span className="avatar topbar-avatar" title={user.username}>
            {user.username.slice(0, 2).toUpperCase()}
          </span>
        )}
      </header>

      {open && (
        <div className="sheet-wrap">
          <div className="sheet-backdrop" aria-hidden="true" onClick={() => close(true)} />
          <aside className="sheet" role="dialog" aria-modal="true" aria-label="Menu" id="mobile-menu-sheet" ref={sheet}>
            <div className="sheet-handle" aria-hidden="true" />
            <div className="sheet-head">
              <span className="brand">
                <span className="brand-mark" aria-hidden="true">F</span>
                <span className="brand-name">FOKUS</span>
              </span>
              <button type="button" className="icon-btn sheet-close" aria-label="Close the menu"
                      onClick={() => close(true)}>
                <IconClose size={20} />
              </button>
            </div>
            <div className="sheet-body">
              <SideNav />
            </div>
            <SideAccount />
          </aside>
        </div>
      )}
    </>
  );
};

export default MobileMenu;
