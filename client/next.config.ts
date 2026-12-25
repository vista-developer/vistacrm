import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** The API's origin, for `connect-src`. Empty when the variable is missing or not a URL. */
function apiOrigin(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_BASE_URL ?? "").origin;
  } catch {
    return "";
  }
}

/**
 * Headers for the customer pages (`/q`, plan 19b section 5.10, and `/p`, plan 20) and nothing else.
 * `'unsafe-inline'` scripts are needed because this app uses partial prerendering, where a nonce
 * does not work; the page compensates by never using `dangerouslySetInnerHTML` and by showing the
 * document in a sandboxed frame that cannot run scripts. Development also needs `'unsafe-eval'`
 * (React debugging) and a WebSocket (hot reload).
 */
function publicPageHeaders() {
  const connect = ["'self'", apiOrigin()];
  if (isDev) connect.push("ws:", "wss:");
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect.filter(Boolean).join(" ")}`,
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "Referrer-Policy", value: "no-referrer" },
    { key: "X-Robots-Tag", value: "noindex, nofollow" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
  ];
}

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (client/Dockerfile).
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  async redirects() {
    return [
      { source: "/accounts", destination: "/companies", permanent: false },
      { source: "/accounts/:id", destination: "/companies/:id", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/q/:path*", headers: publicPageHeaders() },
      { source: "/p/:path*", headers: publicPageHeaders() },
      {
        // The service worker must never be cached, or a fix would not reach browsers.
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          {
            key: "Content-Security-Policy",
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
