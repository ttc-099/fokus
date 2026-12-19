// src/components/MobileMenu.tsx
// the phone chrome: a three-line button top left that opens the sections
// and sign out, since the side column is hidden on a narrow screen.
// while open, the sheet is a modal dialog: focus stays inside it, the
// backdrop is not a tab stop, and closing returns focus to the button.

import { useEffect, useRef, useState, type ReactElement } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../services/api";
import { signOut } from "../services/session";
import {
  IconMap, IconGrid, IconSettings, IconChart, IconUsers, IconLayers,
  IconLogout, IconMenu, IconClose,
} from "./icons";

type NavItem = { to: string; label: string; icon: ReactElement; exact?: boolean; also?: string[] };

const learnerNav: NavItem[] = [
  { to: "/", label: "My roadmaps", icon: <IconMap size={19} />, exact: true },
  { to: "/settings", label: "Settings", icon: <IconSettings size={19} /> },
];

// the admin console's overview is also what "/" shows to an admin
const adminNav: NavItem[] = [
  { to: "/admin", label: "Overview", icon: <IconGrid size={19} />, exact: true, also: ["/"] },
  { to: "/admin/usage", label: "Usage & cost", icon: <IconChart size={19} /> },
  { to: "/admin/users", label: "Users", icon: <IconUsers size={19} /> },
  { to: "/admin/content", label: "Content", icon: <IconLayers size={19} /> },
  { to: "/settings", label: "Settings", icon: <IconSettings size={19} /> },
];

const FOCUSABLE = "a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex='-1'])";

const MobileMenu = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLElement>(null);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) menuButton.current?.focus();
  };

  // any navigation closes the drawer, so it never floats over a new page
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

  const items = user?.isAdmin ? adminNav : learnerNav;
  const isActive = (item: NavItem) =>
    item.exact
      ? location.pathname === item.to || (item.also ?? []).includes(location.pathname)
      : location.pathname.startsWith(item.to);

  const doSignOut = async () => {
    await signOut(setUser);
    navigate("/login", { replace: true });
  };

  return (
    <>
      <div className="mobile-topbar">
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Open the menu"
          aria-expanded={open}
          aria-controls="mobile-menu-sheet"
          ref={menuButton}
          onClick={() => setOpen(true)}
        >
          <IconMenu size={22} />
        </button>
        <span className="brand-mark">F</span>
        <span className="brand-name">FOKUS</span>
      </div>

      {open && (
        <div className="sheet-wrap">
          <div className="sheet-backdrop" aria-hidden="true" onClick={() => close(true)} />
          <aside className="sheet" role="dialog" aria-modal="true" aria-label="Menu" id="mobile-menu-sheet" ref={sheet}>
            <div className="sheet-head">
              <span className="sheet-brand">
                <span className="brand-mark">F</span>
                <span className="brand-name">FOKUS</span>
              </span>
              <button type="button" className="sheet-close" aria-label="Close the menu"
                      onClick={() => close(true)}>
                <IconClose size={20} />
              </button>
            </div>

            <nav className="sheet-nav">
              {items.map((item) => (
                <Link key={item.to} to={item.to}
                      aria-current={isActive(item) ? "page" : undefined}
                      className={`sheet-link ${isActive(item) ? "active" : ""}`}>
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>

            <div className="sheet-foot">
              {user && (
                <>
                  <div className="side-user">
                    <span className="side-avatar">{user.username.slice(0, 2).toUpperCase()}</span>
                    <span className="side-username">{user.username}</span>
                  </div>
                  <button type="button" className="side-signout" onClick={doSignOut}>
                    <IconLogout size={16} />
                    <span>Sign out</span>
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

export default MobileMenu;
