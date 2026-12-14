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

/** WeekSummaryFacts as the database keeps them (jsonb): every bigint as its decimal string. */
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

/** The facts storeFacts kept, as they were. */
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

/**
 * A live fund, as writeWeekSummaries reads it from the database. `giveBackTxs` are the transactions the agent proposed
 * its give-back expenses in (giveBackTransactions, spec 7.3), lowercase.
 */
export type SummaryFund = {
  id: string;
  address: Address;
  version: FundVersion;
  createdBlock: bigint;
  weeklyFee: bigint;
  giveBackTxs: ReadonlySet<string>;
};

/** What writeWeekSummaries reads on the chain: chainWeekSummaryDeps reads it for real, a test stands in for it. */
export type WeekSummaryDeps = {
  /** The agent this web runs: a fund that names another one gets no summary. */
  agent: Address;
  /** The fund at the latest block: its week, its start, its agent and whether it's closed. */
  status: (fund: Address) => Promise<{ week: bigint; startTime: bigint; agent: Address; closed: boolean }>;
  /** The photo of the fund's week `week`, read at its last block. */
  facts: (fund: SummaryFund, week: bigint, startTime: bigint) => Promise<WeekSummaryFacts>;
};

type SummaryClient = Pick<PublicClient, "getBlock" | "getBlockNumber" | "multicall" | "readContract">;

/**
 * The chain's side of the summaries: Celo through CELO_RPC_URL, the history as the screens read it (what the database
 * keeps plus the node: logReader; the node alone for a hole: completeHistory), and the agent every new fund names.
 */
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
        // A hole in the history would leave a contribution or a reimbursement out of the summary (3/11): the node
        // fills it, or nothing is written from it.
        readFundEvents(logs, fund.address, fund.createdBlock, last).then((read) =>
          completeHistory({ snapshot, events: read, fromBlock: fund.createdBlock, node: (from, to) => readFundEvents(node, fund.address, from, to) }),
        ),
      ]);
      const clock = { block: last, timestamp: snapshot.timestamp };
      // The same weekOf as the screen (read-fund.ts), so the summary's dues are the week's list as it closed.
      const weekOf = (event: (typeof events)[number]) => weekAt(blockTime(event.blockNumber, clock), snapshot.startTime);
      const giveBacks = proposalsIn(events, fund.giveBackTxs);
      return weekSummary({ fund: snapshot, balance, weeklyFee: fund.weeklyFee, events, first, weekOf, giveBacks });
    },
  };
}

/**
 * The heartbeat's step after its conversions (spec, 9.4): for each live fund of our agent, the photo of its last
 * week that closed, if it doesn't have one yet. Only that week, never an older one: after a heartbeat that was down
 * over a week, the skipped week gets none. A closed fund, or one that names another agent, gets none. A fund that
 * fails is logged and tried again on the next heartbeat, and the others go on: this never throws.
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

/**
 * The week's summary as the text that goes to the group (spec, 9.4), in the language of `m`: the heading, the
 * balance, who didn't pay the week's fee when it closed (or, in a summary kept before 14/12/2026, who owed in total),
 * what happened, and the link to the fund. `names` are the screen's (in the public view, "Miembro N"); `link` is null
 * where there's nobody to send it to. The reimbursements, the payments and who joined say it with the movements' own
 * sentences, and an account with no name reads as it does there: "alguien", and "una cuenta nueva" for who joined.
 */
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
