import type { Metadata, Viewport } from "next";
import "./globals.css";
import { NAME, TAGLINE } from "@/lib/brand";
import QueryProvider from "@/providers/QueryProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: NAME,
  description: TAGLINE,
  icons: { icon: [{ url: "/icon-owld-round-tab.svg", type: "image/svg+xml" }, { url: "/icon-owld-round-tab-48.png", sizes: "48x48" }], apple: "/icon-owld-180.png" },
  // The picture shown when a link is sent in a chat.
  openGraph: { siteName: NAME, type: "website", images: [{ url: "/icon-owld-wide.png", width: 1200, height: 630 }] },
  appleWebApp: { capable: true, title: NAME, statusBarStyle: "black" },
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
