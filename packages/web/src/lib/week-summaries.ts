import {
  FUND_FACTORY_BLOCK,
  type FundVersion,
  type LogReader,
  type WeekSummaryFacts,
  fundAbi,
  readFund,
  readFundEvents,
  shortMessage,
  weekBlockRange,
  weekSummary,
} from "@tesoreria/agent";
import { and, eq } from "drizzle-orm";
import { type Address, type PublicClient, getAddress, isAddressEqual } from "viem";
import { agentAddress } from "./agent-address";
import { celoClient, logReader, nodeLogReader } from "./chain";
import { blockTime, weekAt } from "./chain-time";
import type { Db } from "./db/client";
import { type StoredWeekSummary, funds, weekSummaries } from "./db/schema";
import { formatDay, formatMoney } from "./format";
import { readBalance } from "./fund-balance";
import { giveBackTransactions, proposalsIn } from "./give-backs";
import { completeHistory } from "./history";
import type { Messages } from "./i18n/messages";

export function storeFacts(facts: WeekSummaryFacts): StoredWeekSummary {
  return {
    week: facts.week.toString(),
    block: facts.block.toString(),
    startsAt: facts.startsAt.toString(),
    endsAt: facts.endsAt.toString(),
    balance: facts.balance.toString(),
    dues: facts.dues.map(({ member, owed }) => ({ member, owed: owed.toString() })),
    duesOfTheWeek: facts.duesOfTheWeek,
    contributed: facts.contributed.toString(),
    reimbursements: facts.reimbursements.map(({ member, amount }) => ({ member, amount: amount.toString() })),
    payments: facts.payments.map(({ member, amount, note, givenBack }) => ({ member, amount: amount.toString(), note, givenBack })),
    joined: [...facts.joined],
  };
}

export function readFacts(stored: StoredWeekSummary): WeekSummaryFacts {
  return {
    week: BigInt(stored.week),
    block: BigInt(stored.block),
    startsAt: BigInt(stored.startsAt),
    endsAt: BigInt(stored.endsAt),
    balance: BigInt(stored.balance),
    dues: stored.dues.map(({ member, owed }) => ({ member: getAddress(member), owed: BigInt(owed) })),
    duesOfTheWeek: stored.duesOfTheWeek ?? false,
    contributed: BigInt(stored.contributed),
    reimbursements: stored.reimbursements.map(({ member, amount }) => ({ member: getAddress(member), amount: BigInt(amount) })),
    payments: stored.payments.map(({ member, amount, note, givenBack }) => ({
      member: getAddress(member),
      amount: BigInt(amount),
      note,
      givenBack: givenBack ?? false,
    })),
    joined: stored.joined.map((member) => getAddress(member)),
  };
}

/** `giveBackTxs` are lowercase. */
export type SummaryFund = {
  id: string;
  address: Address;
  version: FundVersion;
  createdBlock: bigint;
  weeklyFee: bigint;
  giveBackTxs: ReadonlySet<string>;
};

export type WeekSummaryDeps = {
  agent: Address;
  status: (fund: Address) => Promise<{ week: bigint; startTime: bigint; agent: Address; closed: boolean }>;
  facts: (fund: SummaryFund, week: bigint, startTime: bigint) => Promise<WeekSummaryFacts>;
};

type SummaryClient = Pick<PublicClient, "getBlock" | "getBlockNumber" | "multicall" | "readContract">;

export function chainWeekSummaryDeps(
  client: SummaryClient = celoClient(),
  logs: LogReader = logReader(),
  agent: Address = agentAddress(),
  node: LogReader = nodeLogReader(),
): WeekSummaryDeps {
  return {
    agent,
    status: async (fund) => {
      const [week, startTime, fundAgent, closed] = await client.multicall({
        allowFailure: false,
        contracts: [
          { address: fund, abi: fundAbi, functionName: "currentWeek" },
          { address: fund, abi: fundAbi, functionName: "startTime" },
          { address: fund, abi: fundAbi, functionName: "agent" },
          { address: fund, abi: fundAbi, functionName: "closed" },
        ],
      });
      return { week, startTime, agent: fundAgent, closed };
    },
    facts: async (fund, week, startTime) => {
      const { first, last } = await weekBlockRange(client, { startTime, week, from: fund.createdBlock });
      const snapshot = await readFund(client, { address: fund.address, version: fund.version }, last);
      if (snapshot.week !== week) throw new Error(`Block ${last} is in week ${snapshot.week}, not in week ${week}`);
      const [balance, events] = await Promise.all([
        readBalance(client, snapshot),
        // A hole in the history would leave a contribution or a reimbursement out of the summary: the node fills it, or
        // nothing is written from it.
        readFundEvents(logs, fund.address, fund.createdBlock, last).then((read) =>
          completeHistory({ snapshot, events: read, fromBlock: fund.createdBlock, node: (from, to) => readFundEvents(node, fund.address, from, to) }),
        ),
      ]);
      const clock = { block: last, timestamp: snapshot.timestamp };
      // The same weekOf as the screen, so the summary's dues are the week's list as it closed.
      const weekOf = (event: (typeof events)[number]) => weekAt(blockTime(event.blockNumber, clock), snapshot.startTime);
      const giveBacks = proposalsIn(events, fund.giveBackTxs);
      return weekSummary({ fund: snapshot, balance, weeklyFee: fund.weeklyFee, events, first, weekOf, giveBacks });
    },
  };
}

/**
 * Only the last week that closed, never an older one: after a heartbeat that was down over a week, the skipped week
 * gets none. A fund that fails is tried again on the next heartbeat, and the others go on: this never throws.
 */
export async function writeWeekSummaries(db: Db, deps: WeekSummaryDeps): Promise<void> {
  let live: { id: string; address: string | null; version: FundVersion; createdBlock: bigint | null; weeklyFee: bigint }[];
  try {
    live = await db
      .select({ id: funds.id, address: funds.address, version: funds.version, createdBlock: funds.createdBlock, weeklyFee: funds.weeklyFee })
      .from(funds)
      .where(eq(funds.status, "live"));
  } catch (error) {
    console.error(`Could not list the funds for their week summaries: ${shortMessage(error)}`);
    return;
  }
  for (const row of live) {
    if (row.address === null) continue;
    try {
      // Inside the try: an address that doesn't parse costs that one fund its summary, never the others'.
      const fund: SummaryFund = {
        id: row.id,
        address: getAddress(row.address),
        version: row.version,
        createdBlock: row.createdBlock ?? FUND_FACTORY_BLOCK,
        weeklyFee: row.weeklyFee,
        giveBackTxs: await giveBackTransactions(db, row.id),
      };
      await writeLastWeek(db, deps, fund);
    } catch (error) {
      console.error(`Could not write the week summary of ${row.address}: ${shortMessage(error)}`);
    }
  }
}

async function writeLastWeek(db: Db, deps: WeekSummaryDeps, fund: SummaryFund): Promise<void> {
  const status = await deps.status(fund.address);
  if (status.closed || !isAddressEqual(status.agent, deps.agent) || status.week === 0n) return;
  const week = status.week - 1n;
  const [kept] = await db
    .select({ week: weekSummaries.week })
    .from(weekSummaries)
    .where(and(eq(weekSummaries.fundId, fund.id), eq(weekSummaries.week, Number(week))));
  if (kept !== undefined) return;
  const facts = await deps.facts(fund, week, status.startTime);
  await db.insert(weekSummaries).values({ fundId: fund.id, week: Number(week), block: facts.block, facts: storeFacts(facts) }).onConflictDoNothing();
}

export function weekSummaryText(
  facts: WeekSummaryFacts,
  { fundName, agreedExpense, names, link }: { fundName: string; agreedExpense: string; names: ReadonlyMap<Address, string>; link: string | null },
  m: Messages,
): string {
  const s = m.summary;
  const t = m.timeline;
  const who = (account: Address) => names.get(getAddress(account)) ?? t.someone;
  const pesos = (units: bigint) => formatMoney(units, m);
  const day = (seconds: bigint) => formatDay(new Date(Number(seconds) * 1000), m);
  const owing = facts.dues.filter((d) => d.owed > 0n);
  // A summary kept before the weekly dues (14/12/2026) lists each one's debt in total; a new one, who left the week's fee unpaid.
  const paidLine = facts.duesOfTheWeek ? s.paid : s.paidInTotal;
  const dues =
    owing.length === 0
      ? [s.allPaid]
      : [paidLine(facts.dues.length - owing.length, facts.dues.length), ...owing.map((d) => `· ${s.owes(who(d.member), pesos(d.owed))}`)];
  const happened = [
    ...(facts.contributed > 0n ? [s.contributed(pesos(facts.contributed))] : []),
    ...facts.reimbursements.map((r) => t.reimbursed(pesos(r.amount), who(r.member), agreedExpense)),
    ...facts.payments.map((p) =>
      s.approvedPayment(p.givenBack ? t.proposal.giveBack(pesos(p.amount), who(p.member), "") : t.proposal.pay(pesos(p.amount), who(p.member), p.note)),
    ),
    // As the movements say a MemberAdded: a name the fund doesn't have is "una cuenta nueva", not "alguien".
    ...facts.joined.map((member) => t.memberAdded(names.get(getAddress(member)) ?? t.newAccount)),
  ];
  return [
    `TesorerIA · ${fundName}`,
    s.heading(Number(facts.week) + 1, day(facts.startsAt), day(facts.endsAt)),
    "",
    s.balance(pesos(facts.balance)),
    "",
    ...dues,
    "",
    ...(happened.length === 0 ? [s.nothing] : [s.happened, ...happened.map((line) => `· ${line}`)]),
    ...(link === null ? [] : ["", s.toContribute(link)]),
  ].join("\n");
}
