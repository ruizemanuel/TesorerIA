// The fund chat-check.ts --fork asks about: a Mexican one, in wMXN, a Brazilian one, in wBRL, or a Colombian one, in
// wCOP, created on this machine's anvil fork of Celo and kept in an in-memory database. There's no real fund in Mexican
// pesos, in reais or in Colombian pesos to read yet: Mexico and Brazil are offered, and Colombia is not yet.
// It goes the web's own way wherever the web has one: the draft, the joins, the createFund call and its confirmation
// are funds.ts's, at the country's defaults (countries.ts), so the fund has exactly the terms a draft of its country
// gets, in its language. The rest is the fork's, as in the e2e (e2e/support.ts): the members' wMXN, wBRL or wCOP is
// written into the token's storage, and every transaction is an eth_sendTransaction from an account anvil impersonates.
// Nothing here holds a key or signs, so none of it could reach Celo itself: only an anvil takes such a transaction.
import { randomBytes } from "node:crypto";
import { FEE_BPS, FUND_FACTORY_V2, fundV2Abi } from "@tesoreria/agent";
import { type Address, BaseError, createPublicClient, encodeFunctionData, erc20Abi, getAddress, http, keccak256, toHex, zeroAddress } from "viem";
import { celo } from "viem/chains";
import { FORK_PORT, FORK_RPC, WBRL, WCOP, WMXN, asAccount, setTokenBalance } from "../e2e/support";
import { celoClient } from "../src/lib/chain";
import { withFee } from "../src/lib/contribute";
import { COUNTRIES } from "../src/lib/countries";
import type { CurrentUser } from "../src/lib/current-user";
import { getDb } from "../src/lib/db/client";
import { users } from "../src/lib/db/schema";
import { env } from "../src/lib/env";
import { NBSP, formatMoney } from "../src/lib/format";
import { ProposalAction } from "../src/lib/fund-abi";
import { type FundsResult, confirmDeploy, createDraft, deployCall, joinFund } from "../src/lib/funds";
import { messagesFor } from "../src/lib/i18n/messages";

/** A failure of the fork's setup: its message is the script's own, and says what's wrong. */
export class ForkError extends Error {
  override name = "ForkError";
}

const UNIT = 10n ** 18n;

/** The countries a fork fund can be of: those with a currency whose token the fork can fill (e2e/support.ts). */
export type ForkCountry = "MX" | "BR" | "CO";

/**
 * What a country's fork fund has that its table (countries.ts) doesn't: the token the fork fills, the three people
 * (the first asks), and the group's fund in the country's own language. The fund goes at the country's defaults, and
 * the amounts keep the same proportions of its weekly cap: Mexico's members put in $100 a week and the agent pays back
 * up to $600; Brazil's, R$ 30 and R$ 180; Colombia's, $ 20.000 and $ 120.000. `reimbursed` is what the agent paid the
 * second back of the agreed expense (a fifth of the cap: $480, R$ 144 or $ 96.000 are left); `proposed`, the payment to
 * the third that it proposed for another expense, which nobody has voted yet.
 */
const FORKS: Record<
  ForkCountry,
  {
    token: Address;
    people: readonly [string, string, string];
    name: string;
    agreedExpense: string;
    reimbursed: bigint;
    proposed: { amount: bigint; note: string };
  }
> = {
  MX: {
    token: WMXN,
    people: ["Ana", "Beto", "Caro"],
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    reimbursed: 120n * UNIT,
    proposed: { amount: 80n * UNIT, note: "agua para el partido" },
  },
  BR: {
    token: WBRL,
    people: ["Ana", "Beto", "Caio"],
    name: "Futebol de quinta",
    agreedExpense: "a quadra",
    reimbursed: 36n * UNIT,
    proposed: { amount: 24n * UNIT, note: "água para o jogo" },
  },
  CO: {
    token: WCOP,
    people: ["Ana", "Beto", "Camilo"],
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    reimbursed: 24_000n * UNIT,
    proposed: { amount: 16_000n * UNIT, note: "agua para el partido" },
  },
};

/** The names an RPC URL's host has when it's this machine. */
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * Refuses anything but this machine's anvil forking Celo: CHAIN_MODE=fork; CELO_RPC_URL on this machine, at the port
 * e2e/support.ts writes to; DATABASE_URL in memory, so the fund's rows go nowhere else; and a node there that says it's
 * an anvil, on Celo's chain, with FundFactoryV2 deployed. It says what's wrong, never a setting's value. First it fills
 * in what the settings require and the check never uses, since it has no sessions or passkeys: what serve.ts gives the
 * web on the fork, when the env file has none. So it runs before anything else reads the settings (env()).
 */
async function checkLocalFork(): Promise<void> {
  process.env.RP_ID ||= "localhost";
  process.env.ORIGIN ||= "http://localhost:3000";
  process.env.SESSION_SECRET ||= randomBytes(32).toString("hex");
  const settings = env();
  if (settings.CHAIN_MODE !== "fork") throw new ForkError("--fork runs only with CHAIN_MODE=fork");
  const rpc = new URL(settings.CELO_RPC_URL);
  if (!LOOPBACK.has(rpc.hostname) || Number(rpc.port) !== FORK_PORT) {
    throw new ForkError(`--fork reads the chain only from this machine's anvil: CELO_RPC_URL must be ${FORK_RPC}`);
  }
  if ((settings.DATABASE_URL ?? "memory") !== "memory") {
    throw new ForkError("--fork keeps its fund in memory only: DATABASE_URL must be memory, or unset");
  }
  const node = createPublicClient({ chain: celo, transport: http(FORK_RPC, { retryCount: 0 }) });
  let version: string;
  try {
    version = await node.request({ method: "web3_clientVersion" });
  } catch (error) {
    if (!(error instanceof BaseError)) throw error;
    throw new ForkError(`Nothing answers on ${FORK_RPC}: start the anvil fork first (see the top of chat-check.ts)`);
  }
  if (!version.startsWith("anvil/")) throw new ForkError(`The node on ${FORK_RPC} isn't an anvil`);
  if ((await node.getChainId()) !== celo.id) throw new ForkError(`The anvil on ${FORK_RPC} isn't a fork of Celo`);
  if ((await node.getCode({ address: FUND_FACTORY_V2 })) === undefined) {
    throw new ForkError(`The anvil on ${FORK_RPC} has no FundFactoryV2: it must fork Celo mainnet`);
  }
}

/** What a funds.ts step returned, or why the fork's setup stops there. */
function passed<T>(result: FundsResult<T>, step: string): T {
  if (!result.ok) throw new ForkError(`${step} was refused (${result.status}): ${result.error}`);
  return result;
}

/** A fresh account on the fork: no key, since anvil impersonates it (asAccount). */
const anyone = (): Address => getAddress(toHex(randomBytes(20)));

/**
 * Creates the fund of `country`, Mexican, Brazilian or Colombian, on the fork and keeps it in the database, and returns
 * it with its first member, Ana, who asks; before anything else reads the settings, since it fills some in
 * (checkLocalFork). Three members (Ana, Beto and a third, joined in that order: Caro in Mexico, Caio in Brazil, Camilo
 * in Colombia), 2 votes and a fresh agent. Ana and Beto paid this week's dues, whole after the fee, so the third owes
 * theirs. The agent paid Beto back part of the agreed expense and proposed paying the third for the water, which nobody
 * has voted yet; the reimbursement is the last movement. The amounts are in FORKS.
 */
export async function forkFund(country: ForkCountry): Promise<{ address: Address; viewer: CurrentUser }> {
  await checkLocalFork();
  const db = await getDb();
  const own = COUNTRIES[country];
  const { language, defaults, currency } = own;
  const { token, people, name, agreedExpense, reimbursed, proposed } = FORKS[country];
  const m = messagesFor(language, own.code);
  async function person(who: string): Promise<CurrentUser> {
    const [row] = await db.insert(users).values({ name: who, account: anyone() }).returning();
    return { id: row!.id, name: row!.name, account: getAddress(row!.account) };
  }
  const ana = await person(people[0]);
  const beto = await person(people[1]);
  const third = await person(people[2]);

  // The web's way: Ana's draft in the country's currency, with its cap; Beto and the third join by its link; Ana deploys it.
  const terms = { name, agreedExpense, ...defaults };
  const draft = passed(await createDraft(db, ana.id, terms, m), "The draft");
  for (const member of [beto, third]) passed(await joinFund(db, member.id, draft.inviteCode, m), `${member.name}'s join`);
  const agent = anyone();
  const { call } = passed(await deployCall(db, { fundId: draft.id, userId: ana.id, votesRequired: 2, agent, m }), "The createFund call");
  const transactionHash = await asAccount(ana.account, call.to, call.data);
  const { address: fund } = passed(
    await confirmDeploy(db, { fundId: draft.id, userId: ana.id, transactionHash, client: celoClient(), agent, m }),
    "The fund's confirmation",
  );

  // Ana and Beto contribute this week's fee, whole after the fund's (withFee), from the wMXN, wBRL or wCOP the fork gives them.
  const contribution = withFee(defaults.weeklyFee, FEE_BPS);
  for (const member of [ana, beto]) {
    await setTokenBalance(token, member.account, contribution);
    await asAccount(member.account, token, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [fund, contribution] }));
    await asAccount(member.account, fund, encodeFunctionData({ abi: fundV2Abi, functionName: "contribute", args: [contribution] }));
  }

  // The agent, as it does for an expense entered in the web: a payment proposed for another one, then the agreed one
  // paid back, with a ref made as an expense's is (keccak256 of an id, here a random one).
  const proposal = [ProposalAction.Pay, third.account, zeroAddress, proposed.amount, proposed.note] as const;
  await asAccount(agent, fund, encodeFunctionData({ abi: fundV2Abi, functionName: "propose", args: proposal }));
  const reimbursement = [beto.account, reimbursed, keccak256(toHex(randomBytes(16)))] as const;
  await asAccount(agent, fund, encodeFunctionData({ abi: fundV2Abi, functionName: "reimburseAgreedExpense", args: reimbursement }));

  // The amounts as the country's own screen writes them, with a plain space where it has a no-break one.
  const said = (units: bigint) => formatMoney(units, { locale: language, country: own }).replaceAll(NBSP, " ");
  console.log(
    `On the fork: "${name}", a ${currency.symbol} fund at ${fund}, with ${people[0]}, ${people[1]} and ${people[2]} and 2 votes. ` +
      `${people[0]} and ${people[1]} paid this week's ${said(defaults.weeklyFee)}, the agent proposed paying ${people[2]} ${said(proposed.amount)} ` +
      `and paid ${people[1]} back ${said(reimbursed)} of the agreed expense (${agreedExpense}). ${people[0]} asks.`,
  );
  return { address: fund, viewer: ana };
}
