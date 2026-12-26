import type { MetadataRoute } from "next";
import { NAME, TAGLINE } from "@/lib/brand";

/** Lets the app be added to a home screen and opened like any other. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: NAME, short_name: NAME, description: TAGLINE,
    start_url: "/library", display: "standalone", background_color: "#1ba3bb", theme_color: "#0a0a0a",
    icons: [
      { src: "/icon-owl-round-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-owl-round-512.png", sizes: "512x512", type: "image/png" },
      // Phones cut this one to their own shape, so its teal runs to the edges.
      { src: "/icon-owl-full-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
