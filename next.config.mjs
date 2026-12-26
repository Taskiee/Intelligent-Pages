/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["word-extractor"],
  webpack: (config) => {
    // pdfjs-dist can use a Node canvas package that the browser doesn't need.
    config.resolve.alias.canvas = false;
    // jsPDF can use these to turn web pages into PDFs. Card export doesn't.
    config.resolve.alias.html2canvas = false;
    config.resolve.alias.canvg = false;
    return config;
  },
  async headers() {
    return [
      {
        // Lets the voice engine use several processor cores, which makes
        // narration several times faster. "require-corp" rather than
        // "credentialless", because Safari only supports this one.
        // The video page is left out: it would block YouTube's player.
        source: "/((?!study$).*)",
        headers: [{ key: "Cross-Origin-Embedder-Policy", value: "require-corp" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      { source: "/tts/voices/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // The offline worker has to be checked for updates every time.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default nextConfig;
