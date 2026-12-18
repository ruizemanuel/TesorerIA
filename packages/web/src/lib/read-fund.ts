import {
  type ConversionLoss,
  FUND_FACTORY_BLOCK,
  type FundEvent,
  type FundSnapshot,
  MIN_CONVERSION_USDT,
  conversionLoss,
  joinWeeks,
  proposalQuota,
  readFund,
  readFundEvents,
  weeklyPaid,
} from "@tesoreria/agent";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { type Address, getAddress, isAddressEqual, zeroAddress } from "viem";
import { celoClient, logReader, nodeLogReader } from "./chain";
import { blockTime, weekAt } from "./chain-time";
import type { CountryCode } from "./countries";
import type { CurrentUser } from "./current-user";
import { type Db, getDb } from "./db/client";
import { decisions, expenses, funds, memberships, users, weekSummaries } from "./db/schema";
import { env } from "./env";
import { MAX_MEMBERS, memberFundAbi } from "./fund-abi";
import { readBalance } from "./fund-balance";
import { countryCodeOf } from "./fund-country";
import { type FundView, buildFundView, lastPaidWeek } from "./fund-view";
import { giveBackTransactions, proposalsIn } from "./give-backs";
import { completeHistory } from "./history";
import type { Locale } from "./i18n/locales";
import { messagesFor } from "./i18n/messages";
import { JOIN_REQUEST_DAYS, admitMembers, joinRequestOf, requestsIn } from "./join-requests";
import { ttlMemo } from "./memo";
import { cashOutPending, lastOperationBlock, pendingOperations } from "./operations";
import { waitForBlock } from "./read-your-writes";
import { type ConversionHold, type ProposalState, type TimelineItem, buildTimeline } from "./timeline";
import { readFacts, weekSummaryText } from "./week-summaries";

export type FundScreen = {
  fundId: string;
  block: bigint;
  country: CountryCode;
  view: FundView;
  timeline: TimelineItem[];
  weekSummaries: { week: number; text: string }[];
  invite: string | null;
  viewerIsMember: boolean;
  publicView: boolean;
  contributionOnItsWay: boolean;
  cashOutOnItsWay: boolean;
  /** How many of the agent's proposals this week a member may still ask for. Null in version 1, which has no limit. */
  proposalsLeft: number | null;
  /**
   * What counts as their contribution, to the wei, which the contract takes a GiveBack off. Null in version 1, whose
   * give-backs are payments.
   */
  giveBackMax: bigint | null;
  lastPaidWeek: bigint | null;
};

export { HistoryGapError, checkHistory, completeHistory } from "./history";

function peopleOf(db: Db, fundId: string) {
  return db
    .select({ userId: users.id, name: users.name, account: users.account })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.fundId, fundId));
}

/**
 * A member sees their fund; anyone sees a fund whose public view is on. What the server writes on it is in `locale`,
 * for the country of the fund's currency, whoever looks at it from wherever.
 */
export async function loadFundScreen(
  address: Address,
  viewer: CurrentUser | null,
  { publicView = false, locale }: { publicView?: boolean; locale: Locale },
): Promise<FundScreen | null> {
  const db = await getDb();
  const [fund] = await db
    .select()
    .from(funds)
    .where(and(eq(funds.address, getAddress(address)), eq(funds.status, "live")));
  if (fund === undefined || (publicView && !fund.publicView)) return null;
  const country = countryCodeOf(getAddress(fund.currency));
  const m = messagesFor(locale, country);
  let people = await peopleOf(db, fund.id);
  let viewerIsMember = viewer !== null && people.some((p) => p.userId === viewer.id);
  // Someone the group just voted in may open the fund before anyone admitted them, from another device: only someone
  // with a request here gets past this without being a member, and only to be admitted.
  const mayBeIn = !publicView && !viewerIsMember && viewer !== null && (await joinRequestOf(db, fund.id, viewer.id)) !== null;
  if (!publicView && !viewerIsMember && !mayBeIn) return null;

  // The balance, the block's time and the history are all read up to the snapshot's block.
  const client = celoClient();
  // Read-your-writes: the viewer's own last operation is on the screen even when the node is a block behind.
  const mine = publicView || viewer === null ? null : await lastOperationBlock(db, viewer.id, getAddress(address));
  if (mine !== null) await waitForBlock(client, mine);
  const snapshot = await readFund(client, { address: getAddress(address), version: fund.version });
  await admitMembers(db, fund.id, snapshot.members);
  // The rows above were read before the chain. Anyone it lists that they lack may have got theirs since: here, or from
  // another visit that admitted them first, whose request is gone by now.
  const known = new Set(people.map((person) => getAddress(person.account)));
  if (snapshot.members.some((member) => !known.has(getAddress(member)))) {
    people = await peopleOf(db, fund.id);
    viewerIsMember = viewer !== null && people.some((p) => p.userId === viewer.id);
  }
  if (!publicView && !viewerIsMember) return null;
  const fromBlock = fund.createdBlock ?? FUND_FACTORY_BLOCK;
  const node = nodeLogReader();
  const [balance, events] = await Promise.all([
    readBalance(client, snapshot),
    readFundEvents(logReader(), snapshot.address, fromBlock, snapshot.block).then((read) =>
      completeHistory({ snapshot, events: read, fromBlock, node: (from, to) => readFundEvents(node, snapshot.address, from, to) }),
    ),
  ]);
  const clock = { block: snapshot.block, timestamp: snapshot.timestamp };

  // A public view without the group's OK shows "Miembro N", in the contract's order.
  const names = new Map<Address, string>();
  if (publicView && !fund.publicNames) snapshot.members.forEach((member, i) => names.set(getAddress(member), m.common.member(i + 1)));
  else for (const p of people) names.set(getAddress(p.account), p.name);
  // Never on the public view, which shows no requests. All of them are named, past reach too: a proposal to add
  // someone reads with the name they asked with, however old.
  const requests = publicView ? [] : await requestsIn(db, fund.id);
  for (const request of requests) if (!names.has(request.account)) names.set(request.account, request.name);
  // The chain's list says who is in now: a member who left keeps their row in the database.
  const onChain = new Set(snapshot.members.map((member) => getAddress(member)));
  const memberNames = people.filter((person) => onChain.has(getAddress(person.account))).map((person) => person.name);

  const weekOf = (e: FundEvent) => weekAt(blockTime(e.blockNumber, clock), snapshot.startTime);
  const joined = joinWeeks(events, weekOf);
  // The public view too: the dues are the group's list, and a payment that gave a contribution back says so.
  const giveBacks = proposalsIn(events, await giveBackTransactions(db, fund.id));
  const proposals = await readProposals(snapshot, events, publicView ? null : (viewer?.account ?? null));

  const expenseRows = publicView
    ? []
    : await db
        .select({ id: expenses.id, by: users.name, amount: expenses.amount, note: expenses.note, status: expenses.status, createdAt: expenses.createdAt })
        .from(expenses)
        .innerJoin(users, eq(users.id, expenses.userId))
        .where(eq(expenses.fundId, fund.id))
        .orderBy(desc(expenses.createdAt))
        .limit(20);
  const pending = !publicView && viewer !== null && viewerIsMember ? await pendingOperations(db, viewer.id, snapshot.address) : [];

  const hold = await conversionHold(db, snapshot);

  // The link to the fund goes only to a member: the public view has nobody to send it to.
  const summaryRows = await db
    .select({ week: weekSummaries.week, facts: weekSummaries.facts, createdAt: weekSummaries.createdAt })
    .from(weekSummaries)
    .where(eq(weekSummaries.fundId, fund.id))
    .orderBy(desc(weekSummaries.week));
  const link = publicView ? null : `${env().ORIGIN}/f/${snapshot.address}`;
  const invite = publicView || snapshot.closed || snapshot.members.length >= MAX_MEMBERS ? null : `${env().ORIGIN}/invitacion/${fund.inviteCode}`;
  const summaryTexts = summaryRows.map((row) => ({
    week: row.week,
    text: weekSummaryText(readFacts(row.facts), { fundName: fund.name, agreedExpense: fund.agreedExpense, names, link }, m),
  }));

  // Version 2 has no conversion loss: its contract credits what each conversion got.
  const loss: ConversionLoss = snapshot.version === 1 ? conversionLoss(events) : { byMember: new Map(), byConversion: new Map() };
  const paid = weeklyPaid({ fund: snapshot, events, weekOf, giveBacks });
  const view = buildFundView({
    snapshot,
    name: fund.name,
    agreedExpense: fund.agreedExpense,
    balance,
    weeklyFee: fund.weeklyFee,
    joined,
    paid,
    names,
    viewer: publicView ? null : (viewer?.account ?? null),
    m,
  });
  const timeline = buildTimeline({
    events,
    clock,
    agent: snapshot.agent,
    names,
    agreedExpense: fund.agreedExpense,
    initialWeeklyCap: fund.weeklyCap,
    startTime: snapshot.startTime,
    votesRequired: snapshot.votesRequired,
    memberCount: snapshot.members.length,
    proposals,
    giveBacks,
    conversions: loss.byConversion,
    expenses: expenseRows,
    pending,
    dollar: snapshot.dollar,
    joinRequests: requests
      .filter((request) => request.withinReach)
      .map((request) => ({
        account: request.account,
        name: request.name,
        at: request.open ? request.requestedAt : new Date(request.requestedAt.getTime() + JOIN_REQUEST_DAYS * 86_400_000),
        open: request.open,
      })),
    memberNames,
    canAddMembers: snapshot.members.length < MAX_MEMBERS,
    conversionHold: hold,
    summaries: summaryRows.map((row) => ({ week: row.week, at: row.createdAt })),
    currencyBalance: snapshot.currencyBalance,
    version: snapshot.version,
    feeBps: snapshot.feeBps,
    viewerIsMember: !publicView && viewerIsMember,
    now: new Date(Number(clock.timestamp) * 1000),
    m,
  });
  const contributionOnItsWay = pending.some((operation) => operation.kind === "contribute");
  const cashOutOnItsWay = !publicView && viewer !== null && viewerIsMember ? await cashOutPending(db, viewer.id) : false;
  const member = !publicView && viewerIsMember && snapshot.version === 2 ? (viewer?.account ?? null) : null;
  const seat = member === null ? -1 : snapshot.members.findIndex((address) => isAddressEqual(address, member));
  return {
    fundId: fund.id,
    block: snapshot.block,
    country,
    view,
    timeline,
    weekSummaries: summaryTexts,
    invite,
    viewerIsMember,
    publicView,
    contributionOnItsWay,
    cashOutOnItsWay,
    proposalsLeft: member === null || seat < 0 ? null : (proposalQuota(snapshot, events, member)?.left ?? null),
    giveBackMax: seat < 0 ? null : (snapshot.contributed[seat] ?? null),
    lastPaidWeek: lastPaidWeek(paid),
  };
}

/**
 * The portada and /publico are open to anyone, and every hit would otherwise read the chain. Only the public screen is
 * kept, as it's the same for every viewer of a language; the key carries the language because its sentences are
 * written on the server, and no country, since the fund's address already says it.
 */
const publicFundScreen = ttlMemo("public-fund-screen", 45_000, (key) => {
  const [locale, address] = key.split(":") as [Locale, Address];
  return loadFundScreen(address, null, { publicView: true, locale });
});

export function loadPublicFundScreen(address: Address, locale: Locale): Promise<FundScreen | null> {
  return publicFundScreen(`${locale}:${getAddress(address)}`);
}

/**
 * What waits is all the fund holds in version 1, and in version 2 only what members have pending: a dollar sent
 * straight to a version 2 fund is nobody's, and the agent never converts it.
 */
async function conversionHold(db: Db, snapshot: FundSnapshot): Promise<ConversionHold | null> {
  const waiting = snapshot.version === 2 ? snapshot.totalPendingDollar : snapshot.dollarBalance;
  if (waiting < MIN_CONVERSION_USDT) return null;
  const [latest] = await db
    .select({ kind: decisions.kind, code: decisions.code, status: decisions.status, createdAt: decisions.createdAt })
    .from(decisions)
    .where(
      and(
        // Both addresses are checksummed: the agent's come from viem's decoding, and this one from getAddress.
        eq(decisions.fund, snapshot.address),
        isNull(decisions.expenseId),
        // The fee a version 2 heartbeat sends before converting is no conversion decision, sent or blocked.
        sql`${decisions.action}->>'kind' is distinct from 'pay-fee'`,
        // The heartbeat decides again every 15 minutes while USDT waits, so an older decision may be about other USDT.
        sql`${decisions.createdAt} > now() - interval '30 minutes'`,
      ),
    )
    .orderBy(desc(decisions.createdAt), desc(decisions.id))
    .limit(1);
  if (latest === undefined) return null;
  const held = latest.kind === "skip" || latest.kind === "blocked" || (latest.kind === "convert" && latest.status === "reverted");
  return held ? { usdt: waiting, code: latest.kind === "skip" ? latest.code : null, at: latest.createdAt } : null;
}

async function readProposals(snapshot: FundSnapshot, events: readonly FundEvent[], viewer: Address | null) {
  const proposals = new Map<bigint, ProposalState>();
  const ids = events.flatMap((e) => (e.eventName === "ProposalCreated" ? [e.args.id] : []));
  if (ids.length === 0) return proposals;
  const client = celoClient();
  const address = snapshot.address;
  const reads = await Promise.all(
    ids.map((id) =>
      Promise.all([
        client.readContract({ address, abi: memberFundAbi, functionName: "getProposal", args: [id], blockNumber: snapshot.block }),
        client.readContract({ address, abi: memberFundAbi, functionName: "voteCount", args: [id], blockNumber: snapshot.block }),
        client.readContract({ address, abi: memberFundAbi, functionName: "hasVoted", args: [id, viewer ?? zeroAddress], blockNumber: snapshot.block }),
      ]),
    ),
  );
  ids.forEach((id, i) => {
    const [proposal, votes, voted] = reads[i]!;
    proposals.set(id, { votes: Number(votes), executed: proposal.executed, deadline: BigInt(proposal.deadline), voted });
  });
  return proposals;
}
