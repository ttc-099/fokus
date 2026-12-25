// src/services/scroll.ts
// where the page stands after something changes on it

import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

// brings something into view, at once for people who asked for less motion
export const reveal = (el: Element | null, block: ScrollLogicalPosition) => {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el?.scrollIntoView({ behavior: still ? "auto" : "smooth", block });
};

// a link to another page starts it at the top. going back keeps the browser's own
// position, and a link to a step on the page (#check) scrolls to that step instead
export const useTopOnNewPage = () => {
  const { pathname, hash } = useLocation();
  const how = useNavigationType();
  const from = useRef(pathname);
  useLayoutEffect(() => {
    if (how !== "POP" && !hash) window.scrollTo(0, 0);
    // the keyboard and a screen reader start in the new page too, not on the link that is gone
    if (from.current !== pathname) document.getElementById("main")?.focus({ preventScroll: true });
    from.current = pathname;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
};
