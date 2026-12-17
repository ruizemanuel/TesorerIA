// serve.ts, which Node runs as is, imports this file: nothing here may import the workspace packages (their TypeScript
// imports have no extensions), so the addresses are repeated from @tesoreria/agent, and a unit test checks they are the
// same. Playwright comes in for its types only.
import type { BrowserContext, Locator, Page, Response } from "@playwright/test";
import {
  type Address,
  type Hash,
  type Hex,
  createPublicClient,
  createTestClient,
  createWalletClient,
  encodeAbiParameters,
  erc20Abi,
  getAbiItem,
  getContract,
  http,
  keccak256,
  numberToHex,
  pad,
  parseAbi,
  parseEther,
  stringToHex,
} from "viem";
import { entryPoint07Abi, entryPoint07Address } from "viem/account-abstraction";
import { celo } from "viem/chains";

export const FORK_PORT = 8548;
export const FORK_RPC = `http://127.0.0.1:${FORK_PORT}`;
const transport = http(FORK_RPC);
const client = createPublicClient({ chain: celo, transport });
const test = createTestClient({ chain: celo, mode: "anvil", transport });
const wallet = createWalletClient({ chain: celo, transport });
export const POOL: Address = "0x5D8ef8B839be522b9E3d60a51EDB5837CD0b2391";
export const USDT: Address = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
export const WARS: Address = "0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D";
export const WMXN: Address = "0x337E7456B420bD3481e7FA61fA9850343d610d34";
export const WBRL: Address = "0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0";
export const WCOP: Address = "0x8a1D45e102e886510e891d2Ec656a708991e2D76";

/** Only for this local fork, which nobody else reaches. */
export const HEARTBEAT_SECRET = "e2e-heartbeat-secret-on-the-local-fork-only-0000000000000000000";

export async function advanceClock(seconds: number): Promise<void> {
  await test.increaseTime({ seconds });
  await test.mine({ blocks: 1 });
}

export async function phone(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return page;
}

/**
 * `next dev` sends the HTML before its scripts, and a tap that lands before React hydrates the page is lost (a form
 * goes out as the browser's own POST and comes back empty).
 */
export async function open(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: "networkidle" });
}

export async function accountOf(page: Page): Promise<Address> {
  const me = (await (await page.request.get("/api/me")).json()) as { account: Address };
  return me.account;
}

/**
 * The inicio has a phone timeline and a desktop one in the page, and hides one of them for the width: the same
 * sentence can be there twice.
 */
export function onScreen(page: Page, text: string | RegExp): Locator {
  return page.getByText(text).filter({ visible: true });
}

export async function give(account: Address, { usdt = 0n, wars = 0n }: { usdt?: bigint; wars?: bigint } = {}) {
  await test.setBalance({ address: account, value: parseEther("10") });
  await test.setBalance({ address: POOL, value: parseEther("1") });
  await test.impersonateAccount({ address: POOL });
  for (const [token, amount] of [
    [USDT, usdt],
    [WARS, wars],
  ] as const) {
    if (amount === 0n) continue;
    const hash = await wallet.writeContract({ account: POOL, address: token, abi: erc20Abi, functionName: "transfer", args: [account, amount] });
    await client.waitForTransactionReceipt({ hash });
  }
  await test.stopImpersonatingAccount({ address: POOL });
}

export async function tokenBalanceOf(token: Address, account: Address): Promise<bigint> {
  return client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account] });
}

export async function warsOf(account: Address): Promise<bigint> {
  return tokenBalanceOf(WARS, account);
}

export async function usdtOf(account: Address): Promise<bigint> {
  return tokenBalanceOf(USDT, account);
}

export async function wmxnOf(account: Address): Promise<bigint> {
  return tokenBalanceOf(WMXN, account);
}

function erc7201Slot(id: string): bigint {
  return BigInt(keccak256(encodeAbiParameters([{ type: "uint256" }], [BigInt(keccak256(stringToHex(id))) - 1n]))) & ~0xffn;
}

/**
 * A plain contract's slots, and OpenZeppelin 5's upgradeable ERC20, whose storage struct starts with `balanceOf` at its
 * ERC-7201 namespace.
 */
const BALANCE_MAPPINGS: readonly bigint[] = [...Array.from({ length: 21 }, (_, slot) => BigInt(slot)), erc7201Slot("openzeppelin.storage.ERC20")];

/**
 * Like Foundry's `deal`, for a token `give` has no pool to take it from. A slot that doesn't give the amount is put
 * back as it was, a proxy's storage is the proxy's own (at `token`), and the total supply is left as it was.
 */
export async function setTokenBalance(token: Address, account: Address, amount: bigint): Promise<void> {
  const balance = () => tokenBalanceOf(token, account);
  if ((await balance()) === amount) return;
  const value = numberToHex(amount, { size: 32 });
  for (const mapping of BALANCE_MAPPINGS) {
    const index = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [account, mapping]));
    const before = pad((await client.getStorageAt({ address: token, slot: index })) ?? "0x");
    await test.setStorageAt({ address: token, index, value });
    if ((await balance()) === amount) return;
    await test.setStorageAt({ address: token, index, value: before });
  }
  throw new Error(`Could not find where ${token} keeps its balances: none of the slots tried gives ${account} the amount`);
}

export const fundV2Abi = parseAbi([
  "function currency() view returns (address)",
  "function dollar() view returns (address)",
  "function feeBps() view returns (uint16)",
  "function balanceCap() view returns (uint256)",
  "function pendingDollar(address member) view returns (uint256)",
  "function proposalCount() view returns (uint256)",
  "function propose(uint8 action, address a, address b, uint256 amount, string note) returns (uint256 id)",
  "function vote(uint256 id)",
  "function execute(uint256 id)",
]);

export function fundV2(fund: Address) {
  return getContract({ address: fund, abi: fundV2Abi, client });
}

export async function asAccount(account: Address, to: Address, data: Hex): Promise<Hash> {
  await test.setBalance({ address: account, value: parseEther("10") });
  await test.impersonateAccount({ address: account });
  try {
    const hash = await wallet.sendTransaction({ account, to, data });
    const { status } = await client.waitForTransactionReceipt({ hash });
    if (status !== "success") throw new Error(`The call from ${account} to ${to} reverted: ${hash}`);
    return hash;
  } finally {
    await test.stopImpersonatingAccount({ address: account });
  }
}

/**
 * What credits `net` of a fund's currency whole after the fund's 0.25% fee, to the unit: what Aportar sends for a week,
 * and shows rounded up to the centavo.
 */
export const withFee = (net: bigint) => (net * 10_000n + 9_975n - 1n) / 9_975n;

/**
 * The route answers 202 once it ran (or found the agent busy), and 429 when its once-a-minute limit refuses it: then
 * the page asks once more when the minute ends, and that run is waited for too, or it could take the agent from under
 * the next step. Call it before the operation.
 */
export function agentRunEnds(page: Page): Promise<number> {
  const isRun = (response: Response) => response.url().endsWith("/api/agent/run");
  const first = page.waitForResponse(isRun, { timeout: 30_000 });
  return (async () => {
    const status = (await first).status();
    if (status === 429) await page.waitForResponse(isRun, { timeout: 90_000 });
    return status;
  })();
}

/**
 * It answers 202 while a run after an operation holds the agent, and 200 once it ran. It polls by hand because this
 * file doesn't load Playwright's `expect(...).toPass`; a request that throws (a timeout, a reset connection) counts as
 * "not yet" too, since a slow upstream RPC can push one call past the request's timeout.
 */
export async function heartbeat(page: Page): Promise<void> {
  const deadline = Date.now() + 60_000;
  let last = "";
  for (;;) {
    try {
      const beat = await page.request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${HEARTBEAT_SECRET}` } });
      if (beat.status() === 200) return;
      last = `answered ${beat.status()}`;
    } catch (error) {
      last = `failed with: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (Date.now() > deadline) throw new Error(`The heartbeat still ${last}, 60 s later`);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

export async function latestBlock(): Promise<bigint> {
  return client.getBlockNumber({ cacheTime: 0 });
}

const userOperationEvent = getAbiItem({ abi: entryPoint07Abi, name: "UserOperationEvent" });

/** The gasUsed of the handleOps transaction that ran each operation: the fork bundler sends each one alone. */
export async function operationsGas(account: Address, fromBlock: bigint): Promise<bigint[]> {
  const logs = await client.getLogs({ address: entryPoint07Address, event: userOperationEvent, args: { sender: account }, fromBlock });
  return Promise.all(logs.map(async ({ transactionHash }) => (await client.getTransactionReceipt({ hash: transactionHash })).gasUsed));
}

export async function operationTimes(account: Address, fromBlock: bigint): Promise<Date[]> {
  const logs = await client.getLogs({ address: entryPoint07Address, event: userOperationEvent, args: { sender: account }, fromBlock });
  return Promise.all(logs.map(async ({ blockNumber }) => new Date(Number((await client.getBlock({ blockNumber })).timestamp) * 1000)));
}
