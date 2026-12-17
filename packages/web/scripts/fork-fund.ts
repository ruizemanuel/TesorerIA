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

export class ForkError extends Error {
  override name = "ForkError";
}

const UNIT = 10n ** 18n;

export type ForkCountry = "MX" | "BR" | "CO";

/**
 * The amounts keep the cap's proportions: `reimbursed` is a fifth of the weekly cap, leaving $480, R$ 144 or $ 96.000.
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

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * It says what's wrong, never a setting's value. It first fills in what the settings require and the check never
 * uses (it has no sessions or passkeys), so it must run before anything else reads the settings.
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

function passed<T>(result: FundsResult<T>, step: string): T {
  if (!result.ok) throw new ForkError(`${step} was refused (${result.status}): ${result.error}`);
  return result;
}

const anyone = (): Address => getAddress(toHex(randomBytes(20)));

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

  const contribution = withFee(defaults.weeklyFee, FEE_BPS);
  for (const member of [ana, beto]) {
    await setTokenBalance(token, member.account, contribution);
    await asAccount(member.account, token, encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [fund, contribution] }));
    await asAccount(member.account, fund, encodeFunctionData({ abi: fundV2Abi, functionName: "contribute", args: [contribution] }));
  }

  const proposal = [ProposalAction.Pay, third.account, zeroAddress, proposed.amount, proposed.note] as const;
  await asAccount(agent, fund, encodeFunctionData({ abi: fundV2Abi, functionName: "propose", args: proposal }));
  const reimbursement = [beto.account, reimbursed, keccak256(toHex(randomBytes(16)))] as const;
  await asAccount(agent, fund, encodeFunctionData({ abi: fundV2Abi, functionName: "reimburseAgreedExpense", args: reimbursement }));

  const said = (units: bigint) => formatMoney(units, { locale: language, country: own }).replaceAll(NBSP, " ");
  console.log(
    `On the fork: "${name}", a ${currency.symbol} fund at ${fund}, with ${people[0]}, ${people[1]} and ${people[2]} and 2 votes. ` +
      `${people[0]} and ${people[1]} paid this week's ${said(defaults.weeklyFee)}, the agent proposed paying ${people[2]} ${said(proposed.amount)} ` +
      `and paid ${people[1]} back ${said(reimbursed)} of the agreed expense (${agreedExpense}). ${people[0]} asks.`,
  );
  return { address: fund, viewer: ana };
}
