"use client";

import { useTheme } from "@/providers/ThemeProvider";

export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      onClick={toggle}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="focus-ring rounded-md border border-line px-2.5 py-1.5 text-sm text-ink/60 hover:bg-paper dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
    >
      {theme === "dark" ? "☀ Light" : "☾ Dark"}
    </button>
  );
}
