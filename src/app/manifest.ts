import type { MetadataRoute } from "next";

/** Lets the app be added to a home screen and opened like any other. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Voice Book Reader", short_name: "Book Reader", description: "Listen to your books, follow along on the original page, and study as you go.",
    start_url: "/library", display: "standalone", background_color: "#0a0a0a", theme_color: "#0a0a0a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
