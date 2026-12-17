import {
  FEE_BPS,
  FUND_FACTORY,
  FUND_FACTORY_V2,
  type FundVersion,
  currencyOf,
  fundAbi,
  fundFactoryAbi,
  fundFactoryV2Abi,
  fundV2Abi,
} from "@tesoreria/agent";
import { type SQL, and, asc, desc, eq, isNotNull, isNull, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Base64, Bytes } from "ox";
import {
  type Address,
  type Hash,
  type Hex,
  type PublicClient,
  encodeFunctionData,
  getAddress,
  isAddressEqual,
  parseEventLogs,
  zeroAddress,
} from "viem";
import { entryPoint07Abi, entryPoint07Address } from "viem/account-abstraction";
import { z } from "zod";
import type { UserOperationFinder } from "./chain";
import { type DraftSettings, draftProblem, fundCapProblem } from "./checks";
import { MAX_CREATE_FUND_NONCES, createFundRoom } from "./create-fund-cap";
import { type Db, inTransaction } from "./db/client";
import { funds, memberships, operations, users } from "./db/schema";
import { MAX_MEMBERS, memberFundAbi } from "./fund-abi";
import { fail, isMember, lockFund } from "./fund-rows";
import type { Messages } from "./i18n/messages";
import { requestToJoin } from "./join-requests";
import { PENDING_FOR_MS, finishOperation } from "./operations";

export const MIN_MEMBERS = 3;
export { MAX_MEMBERS };

/** A draft takes it when it's frozen and keeps it: what it was frozen with is what the chain gets, every time. */
export const NEW_FUND_VERSION: FundVersion = 2;

function factoryOf(version: FundVersion): Address {
  return version === 1 ? FUND_FACTORY : FUND_FACTORY_V2;
}

type V2Terms = { currency: Address; dollar: Address; pool: Address; feeBps: number };

/**
 * From the agent's table, the only source: a currency without a dollar, as wMXN, names zero for its dollar and pool. A
 * draft's currency is in its row, so the call built from it and the fund the chain is checked against are the same
 * every time.
 */
function termsOf(currency: Address): V2Terms {
  const c = currencyOf(currency)!;
  return { currency, dollar: c.dollar?.token ?? zeroAddress, pool: c.dollar?.pool ?? zeroAddress, feeBps: FEE_BPS };
}

export type FundsResult<T> = ({ ok: true } & T) | { ok: false; status: number; error: string };

export type DraftSummary = {
  id: string;
  name: string;
  agreedExpense: string;
  weeklyFee: bigint;
  weeklyCap: bigint;
  votesRequired: number | null;
  status: "draft" | "deploying" | "live";
  /**
   * The one it was frozen with once it's `deploying`; while it's a draft, the one it'd have if frozen then, or an
   * older one.
   */
  version: FundVersion;
  /**
   * 0 in version 1. In version 2, its currency's terms' fee, since findDeployed takes a v2 fund live only with those
   * terms; while it's a draft, that of NEW_FUND_VERSION, which deployCall freezes it with.
   */
  feeBps: number;
  currency: Address;
  /** The cap on its balance its createFund names: its currency's when it was made. */
  balanceCap: bigint;
  address: Address | null;
  inviteCode: string;
  creatorId: string;
  creatorName: string;
  /** In the order they joined: the order createFund gets. */
  members: { userId: string; name: string; account: Address }[];
};

/**
 * The draft keeps its currency's cap on its balance: the draft is the deal. The route only lets in a country that's
 * offered.
 */
export async function createDraft(
  db: Db,
  creatorId: string,
  input: DraftSettings,
  m: Messages,
): Promise<FundsResult<{ id: string; inviteCode: string }>> {
  const problem = draftProblem(input, m);
  if (problem !== null) return fail(400, problem);
  const name = input.name.trim();
  const agreedExpense = input.agreedExpense.trim();
  const inviteCode = Base64.fromBytes(Bytes.random(9), { url: true, pad: false });
  const { currency } = m.country;
  const [fund] = await db
    .insert(funds)
    .values({
      name,
      agreedExpense,
      weeklyFee: input.weeklyFee,
      weeklyCap: input.weeklyCap,
      balanceCap: currency.limits.balanceCap,
      version: NEW_FUND_VERSION,
      currency: currency.token,
      creatorId,
      inviteCode,
    })
    .returning({ id: funds.id });
  await db.insert(memberships).values({ fundId: fund!.id, userId: creatorId });
  return { ok: true, id: fund!.id, inviteCode };
}

/** By id when two joined at the same instant, so every reader gets the same order. */
const MEMBER_ORDER = [asc(memberships.joinedAt), asc(memberships.userId)];
const memberFields = { userId: users.id, name: users.name, account: users.account };

function membersQuery(db: Db, fundId: string) {
  return db
    .select(memberFields)
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.fundId, fundId))
    .orderBy(...MEMBER_ORDER);
}

function asMembers(rows: Awaited<ReturnType<typeof membersQuery>>): DraftSummary["members"] {
  return rows.map((row) => ({ ...row, account: getAddress(row.account) }));
}

async function membersOf(db: Db, fundId: string): Promise<DraftSummary["members"]> {
  return asMembers(await membersQuery(db, fundId));
}

async function summarize(db: Db, where: SQL): Promise<DraftSummary | null> {
  const [fund] = await db.select().from(funds).where(where);
  if (fund === undefined) return null;
  const members = await membersOf(db, fund.id);
  const creator = members.find((member) => member.userId === fund.creatorId);
  const runs = fund.status === "draft" ? NEW_FUND_VERSION : fund.version;
  const currency = getAddress(fund.currency);
  return {
    id: fund.id,
    name: fund.name,
    agreedExpense: fund.agreedExpense,
    weeklyFee: fund.weeklyFee,
    weeklyCap: fund.weeklyCap,
    votesRequired: fund.votesRequired,
    status: fund.status,
    version: fund.version,
    feeBps: runs === 2 ? termsOf(currency).feeBps : 0,
    currency,
    balanceCap: fund.balanceCap,
    address: fund.address === null ? null : getAddress(fund.address),
    inviteCode: fund.inviteCode,
    creatorId: fund.creatorId,
    creatorName: creator?.name ?? "",
    members,
  };
}

const uuid = z.uuid();

/** An id from the address bar that isn't a uuid is not found. */
export async function draftById(db: Db, id: string): Promise<DraftSummary | null> {
  return uuid.safeParse(id).success ? summarize(db, eq(funds.id, id)) : null;
}

export function draftByInvite(db: Db, code: string): Promise<DraftSummary | null> {
  return summarize(db, eq(funds.inviteCode, code));
}

/** A live fund takes new members only by a vote, so there the link asks to join and the group proposes them. */
export async function joinFund(
  db: Db,
  userId: string,
  code: string,
  m: Messages,
): Promise<FundsResult<{ fundId: string; status: "draft" | "live" | "requested"; address: Address | null }>> {
  const draft = await draftByInvite(db, code);
  if (draft === null) return fail(404, m.funds.badInvite);
  const joined = { ok: true, fundId: draft.id, status: "draft", address: null } as const;
  if (draft.members.some((member) => member.userId === userId)) {
    return draft.status === "live" ? { ok: true, fundId: draft.id, status: "live", address: draft.address } : joined;
  }
  if (draft.status === "live") {
    const requested = await requestToJoin(db, draft.id, userId, m);
    return requested.ok ? { ok: true, fundId: draft.id, status: "requested", address: draft.address } : requested;
  }
  if (draft.status === "deploying") return fail(409, m.funds.beingCreated);
  if (draft.members.length >= MAX_MEMBERS) return fail(409, m.funds.full);
  // Checked again in the insert, since the read above may be stale: still a draft, as a deploy keeps the list it was
  // built with, and room (two joining at nine would make eleven, which createFund refuses). The row is locked first,
  // so a freeze or another join that got there before has committed by the time the insert reads.
  await inTransaction(db, (tx) => {
    const joining = tx.$count(memberships, eq(memberships.fundId, draft.id));
    return [
      lockFund(tx, draft.id),
      tx
        .insert(memberships)
        .select((qb) =>
          qb
            .select({ fundId: funds.id, userId: sql<string>`${userId}::uuid`.as("user_id"), joinedAt: sql<Date>`now()`.as("joined_at") })
            .from(funds)
            .where(and(eq(funds.id, draft.id), eq(funds.status, "draft"), sql`${joining} < ${MAX_MEMBERS}`)),
        )
        .onConflictDoNothing(),
    ];
  });
  if (await isMember(db, draft.id, userId)) return joined;
  const [now] = await db.select({ status: funds.status }).from(funds).where(eq(funds.id, draft.id));
  return fail(409, now?.status === "draft" ? m.funds.full : m.funds.beingCreated);
}

/**
 * It freezes the draft: nobody joins and the votes don't change until the deploy goes through or is called off. A
 * draft already `deploying` keeps its own version, so a call built again (a resend, a tab opened later) is the same
 * call, to the same factory.
 */
export async function deployCall(
  db: Db,
  {
    fundId,
    userId,
    votesRequired,
    agent,
    version = NEW_FUND_VERSION,
    m,
  }: { fundId: string; userId: string; votesRequired: number; agent: Address; version?: FundVersion; m: Messages },
): Promise<FundsResult<{ call: { to: Address; data: Hex } }>> {
  const draft = await draftById(db, fundId);
  if (draft === null) return fail(404, m.errors.fundNotFound);
  if (draft.creatorId !== userId) return fail(403, m.funds.onlyCreator);
  if (draft.status === "live") return fail(409, m.funds.alreadyCreated);
  const n = draft.members.length;
  if (n < MIN_MEMBERS) return fail(409, m.funds.tooFewMembers);
  if (n > MAX_MEMBERS) return fail(409, m.funds.tooManyMembers(MAX_MEMBERS, n));
  if (!Number.isInteger(votesRequired) || votesRequired < 2 || votesRequired > n - 1) {
    return fail(400, m.funds.votesRange(n));
  }
  // Once it's being created, the votes are the ones being signed: another tab can't change them underneath.
  if (draft.status === "deploying" && draft.votesRequired !== votesRequired) {
    return fail(409, m.funds.votesLocked(draft.votesRequired!));
  }
  // A v2 fund reverts at creation with a weekly cap above its balance cap, the draft's own: createDraft refuses one,
  // but an older draft may have it. Only for the version it's going to have: v1 never had the rule, and a draft that's
  // already `deploying` keeps its own.
  const frozenWith = draft.status === "draft" ? version : draft.version;
  const capProblem = frozenWith === 2 ? fundCapProblem(draft.weeklyCap, m, draft.balanceCap) : null;
  if (capProblem !== null) return fail(400, capProblem);
  // Frozen and read under the fund's lock: whoever got in before is in the call, and nobody gets in after. The
  // version is only set while it's a draft: the statement reads the row as it was before it.
  const [, [frozen], rows] = await inTransaction(db, (tx) => [
    lockFund(tx, fundId),
    tx
      .update(funds)
      .set({
        votesRequired,
        status: "deploying",
        version: sql`case when ${funds.status} = 'draft' then ${version} else ${funds.version} end`,
      })
      .where(
        and(
          eq(funds.id, fundId),
          or(eq(funds.status, "draft"), and(eq(funds.status, "deploying"), eq(funds.votesRequired, votesRequired))),
        ),
      )
      .returning({ id: funds.id, version: funds.version }),
    membersQuery(tx, fundId),
  ]);
  if (frozen === undefined) return fail(409, m.funds.beingCreated); // It changed since the read above.
  return { ok: true, call: createFundCall(frozen.version, draft, asMembers(rows), votesRequired, agent) };
}

/**
 * The only encoding of a createFund: deployCall hands it to the creator to sign, and the bundler gateway sponsors no
 * other (`frozenCreateFunds`), so the two can't drift.
 */
function createFundCall(
  version: FundVersion,
  draft: Pick<DraftSummary, "name" | "agreedExpense" | "weeklyCap" | "balanceCap" | "currency">,
  members: DraftSummary["members"],
  votesRequired: number,
  agent: Address,
): { to: Address; data: Hex } {
  const fields = {
    name: draft.name,
    members: members.map((m) => m.account),
    votesRequired,
    agent,
    agreedExpense: draft.agreedExpense,
    weeklyCap: draft.weeklyCap,
    balanceCap: draft.balanceCap,
  };
  const data =
    version === 1
      ? encodeFunctionData({ abi: fundFactoryAbi, functionName: "createFund", args: [fields] })
      : encodeFunctionData({ abi: fundFactoryV2Abi, functionName: "createFund", args: [{ ...fields, ...termsOf(draft.currency) }] });
  return { to: factoryOf(version), data };
}

/**
 * Exactly what deployCall built when it froze each draft, since nobody joins and the votes don't change until it's
 * live or open again: the only createFunds the bundler gateway sponsors. `agent` is called only if there's a draft:
 * it throws on a misconfigured server, which mustn't stop everyone else's requests.
 */
export async function frozenCreateFunds(db: Db, creatorId: string, agent: () => Address): Promise<{ to: Address; data: Hex }[]> {
  // By draft, then in MEMBER_ORDER, which the grouping below keeps.
  const rows = await db
    .select({
      draft: {
        id: funds.id,
        name: funds.name,
        agreedExpense: funds.agreedExpense,
        weeklyCap: funds.weeklyCap,
        balanceCap: funds.balanceCap,
        currency: funds.currency,
        votesRequired: funds.votesRequired,
        version: funds.version,
      },
      member: memberFields,
    })
    .from(funds)
    .innerJoin(memberships, eq(memberships.fundId, funds.id))
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(funds.creatorId, creatorId), eq(funds.status, "deploying"), isNotNull(funds.votesRequired)))
    .orderBy(asc(funds.id), ...MEMBER_ORDER);
  if (rows.length === 0) return [];
  type Row = (typeof rows)[number];
  const frozen = new Map<string, { draft: Row["draft"]; members: Row["member"][] }>();
  for (const { draft, member } of rows) {
    const entry = frozen.get(draft.id) ?? { draft, members: [] };
    entry.members.push(member);
    frozen.set(draft.id, entry);
  }
  const named = agent();
  return [...frozen.values()].map(({ draft, members }) =>
    createFundCall(draft.version, { ...draft, currency: getAddress(draft.currency) }, asMembers(members), draft.votesRequired!, named),
  );
}

export async function cancelDeploy(
  db: Db,
  { fundId, userId, m }: { fundId: string; userId: string; m: Messages },
): Promise<FundsResult<{ reopened: boolean }>> {
  const draft = await draftById(db, fundId);
  if (draft === null) return fail(404, m.errors.fundNotFound);
  if (draft.creatorId !== userId) return fail(403, m.funds.onlyCreator);
  return { ok: true, reopened: await reopen(db, fundId) };
}

/**
 * In one statement, and never while a createFund for it is on its way or went through: the chain gets that one's
 * list.
 */
async function reopen(db: Db, fundId: string): Promise<boolean> {
  // One without a receipt is spent once another with its nonce went through (a resend pinned to it): the chain took
  // that nonce, so it can never land.
  const resend = alias(operations, "resend");
  const spent = db
    .select({ userOpHash: resend.userOpHash })
    .from(resend)
    .where(and(eq(resend.draftId, operations.draftId), eq(resend.nonce, operations.nonce), isNotNull(resend.transactionHash)));
  const onItsWayOrThrough = db
    .select({ userOpHash: operations.userOpHash })
    .from(operations)
    .where(
      and(
        eq(operations.draftId, fundId),
        eq(operations.kind, "create-fund"),
        or(eq(operations.success, true), and(isNull(operations.success), notExists(spent))),
      ),
    );
  const reopened = await db
    .update(funds)
    .set({ status: "draft", votesRequired: null })
    .where(and(eq(funds.id, fundId), eq(funds.status, "deploying"), notExists(onItsWayOrThrough)))
    .returning({ id: funds.id });
  return reopened.length > 0;
}

type ChainReader = Pick<PublicClient, "getTransactionReceipt" | "multicall" | "readContract">;
type Deployed = { address: Address; block: bigint; version: FundVersion };

type Settings = {
  members: readonly Address[];
  votes: number;
  agent: Address;
  weeklyCap: bigint;
  balanceCap: bigint;
  name: string;
  agreedExpense: string;
  terms: V2Terms | null;
};

async function readSettings(client: ChainReader, fund: Address, version: FundVersion): Promise<Settings> {
  if (version === 1) {
    const [members, votes, agent, weeklyCap, balanceCap, name, agreedExpense] = await client.multicall({
      allowFailure: false,
      contracts: [
        { address: fund, abi: fundAbi, functionName: "members" },
        { address: fund, abi: fundAbi, functionName: "votesRequired" },
        { address: fund, abi: fundAbi, functionName: "agent" },
        { address: fund, abi: fundAbi, functionName: "weeklyCap" },
        { address: fund, abi: memberFundAbi, functionName: "balanceCap" },
        { address: fund, abi: memberFundAbi, functionName: "name" },
        { address: fund, abi: memberFundAbi, functionName: "agreedExpense" },
      ],
    });
    return { members, votes, agent, weeklyCap, balanceCap, name, agreedExpense, terms: null };
  }
  const [members, votes, agent, weeklyCap, balanceCap, name, agreedExpense, currency, dollar, pool, feeBps] = await client.multicall({
    allowFailure: false,
    contracts: [
      { address: fund, abi: fundV2Abi, functionName: "members" },
      { address: fund, abi: fundV2Abi, functionName: "votesRequired" },
      { address: fund, abi: fundV2Abi, functionName: "agent" },
      { address: fund, abi: fundV2Abi, functionName: "weeklyCap" },
      { address: fund, abi: fundV2Abi, functionName: "balanceCap" },
      { address: fund, abi: fundV2Abi, functionName: "name" },
      { address: fund, abi: fundV2Abi, functionName: "agreedExpense" },
      { address: fund, abi: fundV2Abi, functionName: "currency" },
      { address: fund, abi: fundV2Abi, functionName: "dollar" },
      { address: fund, abi: fundV2Abi, functionName: "pool" },
      { address: fund, abi: fundV2Abi, functionName: "feeBps" },
    ],
  });
  return { members, votes, agent, weeklyCap, balanceCap, name, agreedExpense, terms: { currency, dollar, pool, feeBps } };
}

const sameTerms = (a: V2Terms, b: V2Terms) =>
  isAddressEqual(a.currency, b.currency) && isAddressEqual(a.dollar, b.dollar) && isAddressEqual(a.pool, b.pool) && a.feeBps === b.feeBps;

/**
 * Anyone can create funds in the factory, so only a FundCreated by the creator for a fund with exactly the draft's
 * settings is taken for ours. A "mismatch" is a real fund all the same, so it must never be taken for a failure:
 * another createFund would make a second one.
 */
async function findDeployed(
  draft: DraftSummary,
  votesRequired: number | null,
  { transactionHash, client, agent, factory }: { transactionHash: Hash; client: ChainReader; agent: Address; factory: Address },
): Promise<Deployed | "none" | "mismatch" | "unconfirmed"> {
  const creator = draft.members.find((m) => m.userId === draft.creatorId)?.account;
  if (creator === undefined) return "mismatch"; // Can't tell whose it is: never take it for a failure.
  const { version } = draft;
  try {
    const receipt = await client.getTransactionReceipt({ hash: transactionHash });
    const named = (log: { address: Address; args: { fund: Address; creator: Address } }) => ({
      address: log.address,
      fund: log.args.fund,
      creator: log.args.creator,
    });
    const created = (
      version === 1
        ? parseEventLogs({ abi: fundFactoryAbi, eventName: "FundCreated", logs: receipt.logs }).map(named)
        : parseEventLogs({ abi: fundFactoryV2Abi, eventName: "FundCreated", logs: receipt.logs }).map(named)
    ).filter((log) => isAddressEqual(log.address, factory) && isAddressEqual(log.creator, creator));
    for (const { fund } of created) {
      const chain = await readSettings(client, fund, version);
      const sameMembers =
        chain.members.length === draft.members.length && chain.members.every((m, i) => isAddressEqual(m, draft.members[i]!.account));
      if (
        sameMembers &&
        chain.votes === votesRequired &&
        isAddressEqual(chain.agent, agent) &&
        chain.weeklyCap === draft.weeklyCap &&
        chain.balanceCap === draft.balanceCap &&
        chain.name === draft.name &&
        chain.agreedExpense === draft.agreedExpense &&
        (chain.terms === null || sameTerms(chain.terms, termsOf(draft.currency)))
      ) {
        return { address: getAddress(fund), block: receipt.blockNumber, version };
      }
    }
    return created.length === 0 ? "none" : "mismatch";
  } catch {
    return "unconfirmed"; // Not mined yet, or the node didn't answer: try again later, never as "not ours".
  }
}

async function markLive(db: Db, fundId: string, { address, block, version }: Deployed): Promise<FundsResult<{ address: Address }>> {
  await db.update(funds).set({ status: "live", address, createdBlock: block, version }).where(eq(funds.id, fundId));
  return { ok: true, address };
}

/**
 * About 17 s for a createFund the browser just saw land: the bundler reports the receipt as soon as its own node has
 * it, and our node (forno) can be a few seconds behind.
 */
const CONFIRM_WAIT = { tries: 8, everyMs: 2_500 };

export async function confirmDeploy(
  db: Db,
  {
    fundId,
    userId,
    transactionHash,
    client,
    agent,
    factory,
    wait = CONFIRM_WAIT,
    m,
  }: {
    fundId: string;
    userId: string;
    transactionHash: Hash;
    client: ChainReader;
    agent: Address;
    factory?: Address;
    wait?: { tries: number; everyMs: number };
    m: Messages;
  },
): Promise<FundsResult<{ address: Address }>> {
  const draft = await draftById(db, fundId);
  if (draft === null) return fail(404, m.errors.fundNotFound);
  if (draft.creatorId !== userId) return fail(403, m.funds.onlyCreator);
  if (draft.status === "live" && draft.address !== null) return { ok: true, address: draft.address };
  if (draft.status !== "deploying" || draft.votesRequired === null) return fail(409, m.funds.createFirst);
  const read = () => findDeployed(draft, draft.votesRequired, { transactionHash, client, agent, factory: factory ?? factoryOf(draft.version) });
  let found = await read();
  for (let tried = 1; found === "unconfirmed" && tried < wait.tries; tried++) {
    await new Promise((resolve) => setTimeout(resolve, wait.everyMs));
    found = await read();
  }
  if (found === "unconfirmed") return fail(409, m.funds.unconfirmed);
  if (found === "mismatch") return fail(409, m.funds.mismatch);
  if (found === "none") return fail(409, m.funds.notInOperation);
  return markLive(db, fundId, found);
}

export type DeployStep = { address: Address } | { pending: Hash } | { call: { to: Address; data: Hex }; nonce?: bigint };

/**
 * A createFund that never came back is released only by the chain's nonce, read now: the bundler only looks at recent
 * blocks. An unspent nonce means it hasn't landed, and a resend pinned to it can't land as well as it; "unknown"
 * counts as still on its way.
 */
async function nonceState(client: ChainReader, account: Address, nonce: bigint, sentAt: Date): Promise<"recent" | "unspent" | "spent" | "unknown"> {
  // Sent less than PENDING_FOR_MS ago, the bundler still knows it: the browser asks it first.
  if (Date.now() - sentAt.getTime() < PENDING_FOR_MS) return "recent";
  try {
    return (await keyZeroNonce(client, account)) === nonce ? "unspent" : "spent";
  } catch {
    return "unknown";
  }
}

/** Key 0 is the nonce key a createFund from the account goes on. */
function keyZeroNonce(client: ChainReader, account: Address): Promise<bigint> {
  return client.readContract({ address: entryPoint07Address, abi: entryPoint07Abi, functionName: "getNonce", args: [account, 0n] });
}

/**
 * Asked before the draft is frozen, so a creator who reached a cap reads why instead of a generic failure. About the
 * chain's nonce now, the one the browser will send on: one the paymaster already signed is signed again. Also null when
 * the nonce can't be read: the paymaster still holds the caps.
 */
async function createFundCapped(
  db: Db,
  { userId, account, client, dailyLimit, m }: { userId: string; account: Address | undefined; client: ChainReader; dailyLimit: number; m: Messages },
): Promise<ReturnType<typeof fail> | null> {
  if (account === undefined) return null;
  let nonce: bigint;
  try {
    nonce = await keyZeroNonce(client, account);
  } catch {
    return null;
  }
  const room = await createFundRoom(db, userId, nonce, dailyLimit);
  return room === "ok" ? null : fail(429, room === "account" ? m.funds.accountCap(MAX_CREATE_FUND_NONCES) : m.funds.dayCap);
}

/**
 * A createFund that landed though nobody recorded its receipt is found on the chain itself: by then the bundler, which
 * only looks about 2,000 blocks back, would answer "not found" forever. Every operation pinned to `nonce` is looked
 * for, since the one that never came back may land instead of its resend.
 */
async function findLanded(
  db: Db,
  { fundId, userId, nonce, findOperation }: { fundId: string; userId: string; nonce: bigint; findOperation: UserOperationFinder },
): Promise<Hash | null> {
  const pinned = await db
    .select({ userOpHash: operations.userOpHash, createdAt: operations.createdAt })
    .from(operations)
    .where(and(eq(operations.draftId, fundId), eq(operations.userId, userId), eq(operations.kind, "create-fund"), eq(operations.nonce, nonce)));
  const since = new Date(Math.min(...pinned.map((row) => row.createdAt.getTime())));
  let landed: Awaited<ReturnType<UserOperationFinder>>;
  try {
    landed = await findOperation({ userOpHashes: pinned.map((row) => row.userOpHash as Hash), since });
  } catch {
    return null;
  }
  if (landed === null) return null;
  await finishOperation(db, userId, landed);
  return landed.transactionHash;
}

/**
 * A createFund is never sent twice: with one already sent for this draft, a new one is built only once that one is
 * known to have created nothing. `votesRequired` counts only for a new one: a sent one keeps its own.
 */
export async function deployStep(
  db: Db,
  {
    fundId,
    userId,
    votesRequired,
    agent,
    client,
    findOperation,
    createFundDailyLimit,
    factory,
    version = NEW_FUND_VERSION,
    m,
  }: {
    fundId: string;
    userId: string;
    votesRequired: number;
    agent: Address;
    client: ChainReader;
    findOperation: UserOperationFinder;
    /** The day's cap the paymaster holds: CREATE_FUND_DAILY_LIMIT. */
    createFundDailyLimit: number;
    factory?: Address;
    version?: FundVersion;
    m: Messages;
  },
): Promise<FundsResult<DeployStep>> {
  const draft = await draftById(db, fundId);
  if (draft === null) return fail(404, m.errors.fundNotFound);
  if (draft.creatorId !== userId) return fail(403, m.funds.onlyCreator);
  if (draft.status === "live" && draft.address !== null) return { ok: true, address: draft.address };
  const creator = draft.members.find((member) => member.userId === draft.creatorId)?.account;
  const [sent] = await db
    .select({
      userOpHash: operations.userOpHash,
      transactionHash: operations.transactionHash,
      nonce: operations.nonce,
      createdAt: operations.createdAt,
    })
    .from(operations)
    .where(and(eq(operations.draftId, fundId), eq(operations.userId, userId), eq(operations.kind, "create-fund")))
    .orderBy(desc(operations.createdAt))
    .limit(1);
  if (sent !== undefined) {
    let transactionHash = sent.transactionHash as Hash | null;
    if (transactionHash === null) {
      const { nonce } = sent;
      const state = nonce === null || creator === undefined ? "unknown" : await nonceState(client, creator, nonce, sent.createdAt);
      if (state === "unspent") {
        // The same call again, with the votes it was frozen with, pinned to its nonce: whichever of the two lands
        // is the same fund, and the other can't land at all.
        const again = await deployCall(db, { fundId, userId, votesRequired: draft.votesRequired ?? votesRequired, agent, version, m });
        return again.ok ? { ...again, nonce: nonce! } : again;
      }
      if (state === "spent") transactionHash = await findLanded(db, { fundId, userId, nonce: nonce!, findOperation });
      if (transactionHash === null) return { ok: true, pending: sent.userOpHash as Hash };
    }
    const found = await findDeployed(draft, draft.votesRequired, { transactionHash, client, agent, factory: factory ?? factoryOf(draft.version) });
    if (found === "unconfirmed") return fail(409, m.funds.unconfirmed);
    if (found === "mismatch") return fail(409, m.funds.mismatch);
    if (found !== "none") return markLive(db, fundId, found);
    // It failed, and its nonce is spent: open the draft again, so the new call takes the votes chosen now. If it
    // can't open (another createFund for it is on its way or went through), nothing new is built.
    if (!(await reopen(db, fundId)) && draft.status === "deploying") return fail(409, m.funds.beingCreated);
  }
  const capped = await createFundCapped(db, { userId, account: creator, client, dailyLimit: createFundDailyLimit, m });
  if (capped !== null) {
    await reopen(db, fundId); // Frozen by an earlier click that sent nothing: people can join again meanwhile.
    return capped;
  }
  return deployCall(db, { fundId, userId, votesRequired, agent, version, m });
}

/** The fund's id breaks a tie, so "the first live fund" and the rows of Tus fondos are always the same. */
export async function fundsOf(db: Db, userId: string) {
  return db
    .select({ id: funds.id, status: funds.status, address: funds.address, name: funds.name })
    .from(memberships)
    .innerJoin(funds, eq(funds.id, memberships.fundId))
    .where(eq(memberships.userId, userId))
    .orderBy(sql`case when ${funds.status} = 'live' then 0 else 1 end`, asc(memberships.joinedAt), asc(funds.id));
}
