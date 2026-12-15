import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    // Read by both the Auth0 server client and the `useUser` hook.
    NEXT_PUBLIC_PROFILE_ROUTE: "/api/auth/me",
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "s.gravatar.com",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "3000",
      },
    ],
  },
};

export default async function config(phase) {
  // The service worker is only generated for production builds. Serwist hooks
  // into webpack, which is why the build script passes `--webpack`.
  if (phase !== PHASE_PRODUCTION_BUILD) return nextConfig;

  const { default: withSerwistInit } = await import("@serwist/next");
  return withSerwistInit({ swSrc: "src/app/sw.ts", swDest: "public/sw.js" })(nextConfig);
}
