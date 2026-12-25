// src/services/opened.ts
// something that opens over a page (/m/0?check, /review?start). it lives in the
// address, so the back button of a phone closes it instead of leaving the page

import { useLocation, useNavigate } from "react-router-dom";

export const OPENED = { opened: true }; // the state of a link that leads straight to an open one

export const useOpened = (name: string) => {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  return {
    isOpen: new URLSearchParams(search).has(name),
    open: () => navigate({ search: `?${name}` }, { state: OPENED }),
    // back to where it was opened from. a reloaded or shared address has no such place
    close: () => {
      if (state?.opened) navigate(-1);
      else navigate({ search: "" }, { replace: true });
    },
  };
};
