import type { NextConfig } from "next";

type Redirect = Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>[number];

const OLD_HOST = [{ type: "host" as const, value: "tesoreriaia.vercel.app" }];

/**
 * Nothing is left out: its passkeys no longer log in from the new address (there is no /.well-known/webauthn), and the
 * heartbeat calls tesoreria.finance. Next reads `source` (path-to-regexp), so what this rule catches is proved on a
 * real `next start`, not in a test.
 */
export const LEGACY_REDIRECTS: Redirect[] = [
  { source: "/:path*", has: OLD_HOST, destination: "https://tesoreria.finance/:path*", permanent: true },
];
