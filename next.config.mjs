/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [],
  webpack: (config) => {
    // pdfjs-dist ships a Node canvas dependency we don't use in the browser bundle
    config.resolve.alias.canvas = false;
    return config;
  },
};

export default nextConfig;
