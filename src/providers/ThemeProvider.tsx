"use client";

import { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";
type ThemeContextValue = { theme: Theme; toggle: () => void };

// A real default (not null) rather than throwing when no Provider is
// found. In production this hook was crashing every route — including
// /_not-found and static-asset 404s that never render our page tree —
// which pointed to a Next.js chunk-splitting edge case where a context
// module can end up duplicated across server chunks, leaving a consumer
// unable to see a Provider that IS actually mounted higher up. A theme
// toggle should never be able to 500 the whole site, so this falls back
// to a harmless no-op instead of throwing.
const DEFAULT_THEME: ThemeContextValue = { theme: "light", toggle: () => {} };

const ThemeContext = createContext<ThemeContextValue>(DEFAULT_THEME);

const STORAGE_KEY = "theme";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY) as Theme | null;
    const initial = stored ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    setTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");
  }, []);

  function toggle() {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      localStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  }

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
