import { and, eq, sql } from "drizzle-orm";
import { type Db, inTransaction } from "./db/client";
import { createFundNonces, users } from "./db/schema";

/**
 * A nonce lands at most once, so a creator gets at most this many createFunds sponsored, ever: a legit one uses one
 * per fund, and one more for each that reverted. Retrying after a cancelled passkey prompt, or resending one that never
 * came back, reuses the same nonce.
 */
export const MAX_CREATE_FUND_NONCES = 3;
/** Any number works, as long as nothing else locks on it. One for everyone: the daily cap counts everyone's rows. */
const CREATE_FUND_CLAIM_LOCK = 4_251_001;

/**
 * The day's cap counts everyone because passkey accounts are free to make: throwaway ones could each take
 * MAX_CREATE_FUND_NONCES and use up the month's sponsorship; a real group creates a fund or two a day. The claim and
 * the check before "Crear fondo" both use these, so the screen never says one thing and the paymaster another.
 */
function caps(db: Db, userId: string, dailyLimit: number) {
  const signed = db.$count(createFundNonces, eq(createFundNonces.userId, userId));
  const signedToday = db.$count(createFundNonces, sql`${createFundNonces.createdAt} > now() - interval '1 day'`);
  return { account: sql<boolean>`${signed} < ${MAX_CREATE_FUND_NONCES}`, day: sql<boolean>`${signedToday} < ${dailyLimit}` };
}

/**
 * A nonce already signed is signed again: it can't land twice. The lock comes first, so two claims never count the same
 * rows: under READ COMMITTED, Neon's default, the counts after it see what the other committed, and under REPEATABLE
 * READ they would miss it.
 */
export async function claimCreateFundNonce(db: Db, userId: string, nonce: bigint, dailyLimit: number): Promise<boolean> {
  const [, , [claimed]] = await inTransaction(db, (tx) => {
    const room = caps(tx, userId, dailyLimit);
    return [
      tx.execute(sql`select pg_advisory_xact_lock(${CREATE_FUND_CLAIM_LOCK})`),
      tx
        .insert(createFundNonces)
        .select((qb) =>
          qb
            .select({ userId: users.id, nonce: sql<bigint>`${nonce.toString()}::numeric`.as("nonce"), createdAt: sql<Date>`now()`.as("created_at") })
            .from(users)
            .where(and(eq(users.id, userId), room.account, room.day)),
        )
        .onConflictDoNothing(),
      tx
        .select({ nonce: createFundNonces.nonce })
        .from(createFundNonces)
        .where(and(eq(createFundNonces.userId, userId), eq(createFundNonces.nonce, nonce))),
    ];
  });
  return claimed !== undefined;
}

export type CreateFundRoom = "ok" | "account" | "day";

/**
 * The creator's own cap first: the day's would send them back tomorrow for nothing. Only a hint: the claim still
 * decides, and someone may take the day's last one in between.
 */
export async function createFundRoom(db: Db, userId: string, nonce: bigint, dailyLimit: number): Promise<CreateFundRoom> {
  const { account, day } = caps(db, userId, dailyLimit);
  const signed = db.$count(createFundNonces, and(eq(createFundNonces.userId, userId), eq(createFundNonces.nonce, nonce)));
  const [room] = await db
    .select({ signed: sql<boolean>`${signed} > 0`, account, day })
    .from(users)
    .where(eq(users.id, userId));
  if (room === undefined) return "account"; // No such person: like the claim, nothing would be signed for them.
  if (room.signed) return "ok";
  if (!room.account) return "account";
  return room.day ? "ok" : "day";
}
