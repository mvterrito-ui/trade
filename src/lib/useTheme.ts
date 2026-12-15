"use client";

import { useCallback, useSyncExternalStore } from "react";
import { THEME_KEY, type Theme } from "./theme";

// Tema salvo neste navegador. O script em layout.tsx aplica antes da página aparecer (sem piscar).

const read = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, read, () => "dark" as Theme);
  const set = useCallback((t: Theme) => {
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.dataset.theme = t;
    localStorage.setItem(THEME_KEY, t);
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
  }, []);
  return [theme, set];
}
