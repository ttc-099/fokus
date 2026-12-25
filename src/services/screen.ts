// src/services/screen.ts
// a phone gets tabs, short lists and full-screen questions. the width is the
// same 860px the stylesheets use

import { useSyncExternalStore } from "react";

const narrow = window.matchMedia("(max-width: 860px)");
const listen = (onChange: () => void) => {
  narrow.addEventListener("change", onChange);
  return () => narrow.removeEventListener("change", onChange);
};

export const usePhone = () => useSyncExternalStore(listen, () => narrow.matches);
