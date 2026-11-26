import { and, desc, eq, gt, isNull, max } from "drizzle-orm";
import { type Address, type Hash, getAddress } from "viem";
import type { Db } from "./db/client";
import { funds, memberships, operations } from "./db/schema";

/** Which of a fund's two tokens an operation moves: its currency, or the dollar it also takes (whatever they are). */
export type OperationToken = "currency" | "dollar";

/** What the column can hold: the two names, and the two it kept before the rename (`wars` and `usdt`). */
type StoredToken = NonNullable<typeof operations.$inferSelect.token>;

/**
 * A token under its current name. Rows kept before the rename still say `wars` (the currency) and `usdt` (the dollar), and
 * a tab opened before the deploy still sends them: they read, and are kept, as the new names. Nothing rewrites the old rows.
 */
export function operationToken(stored: StoredToken): OperationToken {
  return stored === "wars" ? "currency" : stored === "usdt" ? "dollar" : stored;
}

export type OperationInput = {
  userOpHash: Hash;
  kind: "create-fund" | "contribute" | "vote" | "execute" | "cash-out" | "propose" | "key-change";
  fund?: Address;
  amount?: bigint;
  token?: OperationToken;
  /** For `create-fund`: the draft (a `funds` row) it deploys. */
  draftId?: string;
  /** For `create-fund`: its EntryPoint nonce, on key 0. */
  nonce?: bigint;
};

/** After this long without a receipt, an operation stops showing as "en camino" (and a createFund may be released, see funds.ts). */
export const PENDING_FOR_MS = 15 * 60_000;

/**
 * Keeps a member's operation as soon as the bundler took it, before its receipt (spec, 6); a key change, before it
 * goes to the bundler (/api/bundler). Whether this call kept it: false if it was kept already, which changes nothing.
 */
export async function recordOperation(db: Db, userId: string, input: OperationInput): Promise<boolean> {
  const kept = await db
    .insert(operations)
    .values({
      userId,
      userOpHash: input.userOpHash,
      kind: input.kind,
      fund: input.fund ?? null,
      draftId: input.draftId ?? null,
      amount: input.amount ?? null,
      token: input.token ?? null,
      nonce: input.nonce ?? null,
    })
    .onConflictDoNothing()
    .returning({ userOpHash: operations.userOpHash });
  return kept.length > 0;
}

/**
 * The bundler refused the operation outright: it never went out, so it can't land. Only one with no outcome yet is
 * marked, so a receipt's word stands.
 */
export async function recordRefused(db: Db, userId: string, userOpHash: Hash): Promise<void> {
  await db
    .update(operations)
    .set({ success: false })
    .where(and(eq(operations.userOpHash, userOpHash), eq(operations.userId, userId), isNull(operations.success)));
}

/** Whether this member created the draft: only they can say an operation deploys it. */
export async function ownsDraft(db: Db, userId: string, draftId: string): Promise<boolean> {
  const [draft] = await db
    .select({ id: funds.id })
    .from(funds)
    .where(and(eq(funds.id, draftId), eq(funds.creatorId, userId)));
  return draft !== undefined;
}

/**
 * Whether this person is a member of the live fund at `fund`: only they can say an operation is in it, as /api/bundler
 * sponsors one only for them.
 */
export async function inLiveFund(db: Db, userId: string, fund: Address): Promise<boolean> {
  const [row] = await db
    .select({ id: funds.id })
    .from(funds)
    .innerJoin(memberships, eq(memberships.fundId, funds.id))
    .where(and(eq(funds.address, getAddress(fund)), eq(funds.status, "live"), eq(memberships.userId, userId)));
  return row !== undefined;
}

/**
 * Its receipt arrived. Only the member who sent it can say so. `block` is the receipt's block; a page loaded before
 * it was asked for doesn't send it.
 */
export async function finishOperation(
  db: Db,
  userId: string,
  { userOpHash, transactionHash, success, block }: { userOpHash: Hash; transactionHash: Hash; success: boolean; block?: bigint },
): Promise<void> {
  await db
    .update(operations)
    .set({ transactionHash, success, block: block ?? null })
    .where(and(eq(operations.userOpHash, userOpHash), eq(operations.userId, userId)));
}

/**
 * The latest block one of this member's operations landed in, in `fund` or in any fund: what their next read of the
 * chain has to reach to show it (read-your-writes, spec 9.2). Null when none was recorded with its block.
 */
export async function lastOperationBlock(db: Db, userId: string, fund?: Address): Promise<bigint | null> {
  const [row] = await db
    .select({ block: max(operations.block) })
    .from(operations)
    .where(and(eq(operations.userId, userId), fund === undefined ? undefined : eq(operations.fund, fund)));
  return row?.block ?? null;
}

/** A member's operations in a fund still on their way, newest first, their tokens under the current names. */
export async function pendingOperations(db: Db, userId: string, fund: Address, now = new Date()) {
  const rows = await db
    .select()
    .from(operations)
    .where(
      and(
        eq(operations.userId, userId),
        eq(operations.fund, fund),
        isNull(operations.transactionHash),
        gt(operations.createdAt, new Date(now.getTime() - PENDING_FOR_MS)),
      ),
    )
    .orderBy(desc(operations.createdAt));
  return rows.map((row) => ({ ...row, token: row.token === null ? null : operationToken(row.token) }));
}

/**
 * Whether a pass to pesos of this member's went out within PENDING_FOR_MS and has no receipt yet (spec, 9.2): the
 * panel offers no second one meanwhile. A pass belongs to no fund, so it shows on any of theirs.
 */
export async function cashOutPending(db: Db, userId: string, now = new Date()): Promise<boolean> {
  const [row] = await db
    .select({ userOpHash: operations.userOpHash })
    .from(operations)
    .where(
      and(
        eq(operations.userId, userId),
        eq(operations.kind, "cash-out"),
        isNull(operations.transactionHash),
        gt(operations.createdAt, new Date(now.getTime() - PENDING_FOR_MS)),
      ),
    )
    .limit(1);
  return row !== undefined;
}
