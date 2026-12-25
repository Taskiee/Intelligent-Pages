import type { Metadata, Viewport } from "next";
import "./globals.css";
import QueryProvider from "@/providers/QueryProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";

export const metadata: Metadata = {
  title: "Voice Book Reader",
  description: "Listen to your books, follow along on the original page, and study as you go.",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Book Reader", statusBarStyle: "black" },
};
export const viewport: Viewport = { themeColor: "#0a0a0a", viewportFit: "cover" };

// Runs before React hydrates so the correct theme class is present on
// first paint — without this, the page would flash light before
// switching. Dark is the default.
const THEME_INIT_SCRIPT = `
(function () {
  try {
    if (localStorage.getItem('theme') !== 'light') document.documentElement.classList.add('dark');
    document.documentElement.dataset.accent = localStorage.getItem('accent') || 'plain';
  } catch (e) { document.documentElement.classList.add('dark'); }
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>
          <QueryProvider>{children}</QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
