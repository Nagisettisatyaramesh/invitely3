import { existsSync } from "node:fs";
import type { NextConfig } from "next";

const API = process.env.API_URL ?? "http://localhost:4000";

const config: NextConfig = {
  poweredByHeader: false,
  // walk-wide.mp4 (and walk-tall.mp4 for phones) replace the drawn walk-in as soon as they exist
  env: { HERO_CLIP: ["wide", "tall"].filter((k) => existsSync(`${__dirname}/public/boutique/walk-${k}.mp4`)).join(" ").replace(/^tall$/, "") },
  // the back office is served by the API server as static files with a trailing slash
  skipTrailingSlashRedirect: true,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
    localPatterns: [{ pathname: "/uploads/**" }, { pathname: "/campaign/**" }, { pathname: "/studio/**" }],
    qualities: [75, 86],
    minimumCacheTTL: 2678400
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API}/api/:path*` },
      { source: "/uploads/:path*", destination: `${API}/uploads/:path*` },
      { source: "/admin", destination: `${API}/admin/` },
      { source: "/admin/:path*", destination: `${API}/admin/:path*` }
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" }
        ]
      },
      { source: "/boutique/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }] }
    ];
  }
};
export default config;
