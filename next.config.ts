import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The agent pages' server image (Dockerfile) runs the standalone build;
  // Vercel (terrain.ng) builds without it.
  output: process.env.NEXT_STANDALONE ? "standalone" : undefined,
  // The trust-dossier subpage folded back into the landing; keep old
  // links and search results working.
  // Apple fetches this to let the Terrain app open /invite/* links. It has
  // no extension, so say it's JSON.
  async headers() {
    return [
      {
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/how-it-works",
        destination: "/#how-it-works",
        permanent: true,
      },
    ];
  },
  // Allow HMR over the LAN IP so the dev server can be previewed on
  // a phone or another machine on the same network (e.g. checking the
  // mobile breakpoint on an iPhone without deploying). Next 16
  // blocks this by default for safety; the value is dev-only.
  allowedDevOrigins: ["192.168.178.22"],
  // Mapbox tile + sprite hosts. next/image throws by default on
  // remote hosts we haven't allow-listed; the verified-plot photos
  // come from media.terrain.ng (the same CDN the Flutter app uses
  // for listing photography).
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "media.terrain.ng" },
      { protocol: "https", hostname: "api.mapbox.com" },
    ],
  },
};

export default nextConfig;
