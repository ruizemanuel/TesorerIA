import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import type { Hex } from "viem";
import { env } from "./env";

export type SessionData = {
  userId?: string;
  challenge?: Hex;
  challengeAt?: number;
  keyChange?: string;
};

export type Session = SessionData & { save(): Promise<void>; destroy(): void };

export async function getSession(): Promise<Session> {
  const { SESSION_SECRET, ORIGIN } = env();
  return getIronSession<SessionData>(await cookies(), {
    password: SESSION_SECRET,
    cookieName: "tesoreria",
    ttl: 60 * 60 * 24 * 30,
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: ORIGIN.startsWith("https://"), path: "/" },
  });
}
