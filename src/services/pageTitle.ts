// src/services/pageTitle.ts
// the browser tab, the history list and a screen reader all announce this title,
// so every page names itself. without a name the app's own line stands in

import { useEffect } from "react";

export const usePageTitle = (name?: string) => {
  useEffect(() => {
    document.title = name ? `${name} | FOKUS` : "FOKUS, learn anything module by module";
  }, [name]);
};
