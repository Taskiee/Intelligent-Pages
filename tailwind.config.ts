import type { Config } from "tailwindcss";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

// Colours live in globals.css as variables, so every component follows the
// theme without its own dark: rules.
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: token("canvas"),
        panel: token("panel"),
        raised: token("raised"),
        line: token("line"),
        ink: token("ink"),
        muted: token("muted"),
        accent: token("accent"),
        "on-accent": token("on-accent"),
        mark: token("mark"),
        read: token("read"),
        danger: token("danger"),
        good: token("good"),
        run: token("run"),
      },
      fontFamily: {
        serif: ['"Source Serif 4 Variable"', "Georgia", "serif"],
        sans: ["Inter Variable", "system-ui", "sans-serif"],
      },
      borderRadius: { sm: "4px", md: "6px", lg: "8px", xl: "12px" },
    },
  },
  plugins: [],
};
export default config;
