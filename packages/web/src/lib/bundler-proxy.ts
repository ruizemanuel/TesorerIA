import { FUND_FACTORY, FUND_FACTORY_V2, type FundVersion, USDT, WARS, currencyOf, fundV2Abi, shortMessage } from "@tesoreria/agent";
import { ATTRIBUTION_SUFFIX, SAFE_P256_VERIFIERS, SAFE_WEBAUTHN_SHARED_SIGNER } from "@tesoreria/wallet";
import { and, eq, isNotNull } from "drizzle-orm";
import {
  type Abi,
  type Address,
  type Hash,
  type Hex,
  concat,
  decodeFunctionData,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  hexToBigInt,
  hexToNumber,
  isAddress,
  isAddressEqual,
  isHex,
  numberToHex,
  parseAbi,
  size,
  slice,
  zeroAddress,
} from "viem";
import {
  type RpcUserOperation,
  type UserOperation,
  entryPoint07Address,
  formatUserOperation,
  getUserOperationHash,
} from "viem/account-abstraction";
import { MAX_CREATE_FUND_NONCES, claimCreateFundNonce } from "./create-fund-cap";
import type { Db } from "./db/client";
import { funds, memberships } from "./db/schema";
import { ProposalAction, memberFundAbi } from "./fund-abi";
import { frozenCreateFunds } from "./funds";
import { sponsoredJoinRequests } from "./join-requests";

/** What a member's browser needs to send a sponsored UserOperation, and nothing else. */
export const BUNDLER_METHODS = new Set([
  "eth_chainId",
  "eth_supportedEntryPoints",
  "eth_estimateUserOperationGas",
  "eth_sendUserOperation",
  "eth_getUserOperationReceipt",
  "eth_getUserOperationByHash",
  "pimlico_getUserOperationGasPrice",
  "pm_getPaymasterStubData",
  "pm_getPaymasterData",
]);

/** What these estimate, stub, sign or send is paid by the paymaster; the others only read. */
const WITH_USER_OP = new Set(["eth_estimateUserOperationGas", "eth_sendUserOperation", "pm_getPaymasterStubData", "pm_getPaymasterData"]);
const CELO = numberToHex(42220);
const SUFFIX = ATTRIBUTION_SUFFIX.slice(2).toLowerCase();

function isTagged(userOp: unknown): boolean {
  const callData = typeof userOp === "object" && userOp !== null ? (userOp as { callData?: unknown }).callData : undefined;
  return typeof callData === "string" && callData.toLowerCase().endsWith(SUFFIX);
}

export type BundlerRequest = { jsonrpc: "2.0"; id: number | string | null; method: string; params: unknown[] };
export type BundlerCheck = { ok: true; request: BundlerRequest } | { ok: false; status: 400 | 401 | 403 | 502; error: string };

/**
 * Rebuilt from scratch, so nothing else the browser sends reaches Pimlico. viem tags the callData before it asks for
 * anything, so the estimate and the stub carry the tag too.
 */
export function checkBundlerRequest(body: unknown, account: Address | null, sponsorshipPolicyId: string): BundlerCheck {
  if (account === null) return { ok: false, status: 401, error: "Log in first" };
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, status: 400, error: "One JSON-RPC request at a time" };
  }
  const { id = null, method, params = [] } = body as { id?: unknown; method?: unknown; params?: unknown };
  if (typeof method !== "string" || !BUNDLER_METHODS.has(method)) {
    return { ok: false, status: 403, error: `Method not allowed: ${String(method)}` };
  }
  if (!Array.isArray(params)) return { ok: false, status: 400, error: "params must be an array" };
  if (typeof id !== "number" && typeof id !== "string" && id !== null) return { ok: false, status: 400, error: "Bad id" };
  if (!WITH_USER_OP.has(method)) return { ok: true, request: { jsonrpc: "2.0", id, method, params } };

  const [userOp, entryPoint] = params as [unknown, unknown];
  const sender = typeof userOp === "object" && userOp !== null ? (userOp as { sender?: unknown }).sender : undefined;
  if (typeof sender !== "string" || !isAddress(sender, { strict: false }) || !isAddressEqual(sender, account)) {
    return { ok: false, status: 403, error: "Only your own account's operations" };
  }
  if (typeof entryPoint !== "string" || !isAddress(entryPoint, { strict: false }) || !isAddressEqual(entryPoint, entryPoint07Address)) {
    return { ok: false, status: 400, error: "EntryPoint v0.7 only" };
  }
  if (!isTagged(userOp)) return { ok: false, status: 400, error: "The operation must end with TesorerIA's attribution tag" };
  if (method.startsWith("pm_")) {
    // ERC-7677: [userOp, entryPoint, chainId, context]. The policy is always the server's.
    if (params[2] !== CELO) return { ok: false, status: 400, error: "Celo only" };
    return { ok: true, request: { jsonrpc: "2.0", id, method, params: [userOp, entryPoint, CELO, { sponsorshipPolicyId }] } };
  }
  return { ok: true, request: { jsonrpc: "2.0", id, method, params: [userOp, entryPoint] } };
}

export type OperationCall = { to: Address; value: bigint; data: Hex };

/** Safe4337Module's `operation`: 0 is a call, 1 a delegatecall. */
const safe4337Abi = parseAbi([
  "function executeUserOp(address to, uint256 value, bytes data, uint8 operation)",
  "function executeUserOpWithErrorString(address to, uint256 value, bytes data, uint8 operation)",
]);
const multiSendAbi = parseAbi(["function multiSend(bytes transactions)"]);
/** Safe 1.4.1's MultiSendCallOnly, which permissionless delegates a batch to: it can only call, never delegatecall. */
const MULTI_SEND_CALL_ONLY: Address = "0x9641d764fc13c8B624c04430C7356C1C7C8102e2";

/**
 * Only if encoding what was decoded gives back exactly `data`: then what's checked is what the contract runs, whatever
 * bytes someone squeezed in or left out.
 */
function decodeExactly<const abi extends Abi>(abi: abi, data: Hex) {
  try {
    const decoded = decodeFunctionData({ abi, data });
    const again = encodeFunctionData({ abi, functionName: decoded.functionName, args: decoded.args } as Parameters<typeof encodeFunctionData>[0]);
    return again === data.toLowerCase() ? decoded : null;
  } catch {
    return null;
  }
}

/** MultiSend's packed list: per call, operation (1 byte), to (20), value (32), data length (32) and data. Only calls. */
function unpackMultiSend(transactions: Hex): OperationCall[] | null {
  const calls: OperationCall[] = [];
  const total = size(transactions);
  for (let at = 0; at < total; ) {
    if (total - at < 85) return null;
    if (hexToNumber(slice(transactions, at, at + 1)) !== 0) return null;
    const to = getAddress(slice(transactions, at + 1, at + 21));
    const value = hexToBigInt(slice(transactions, at + 21, at + 53));
    const length = hexToBigInt(slice(transactions, at + 53, at + 85));
    if (length > BigInt(total - at - 85)) return null;
    const data = length === 0n ? "0x" : slice(transactions, at + 85, at + 85 + Number(length));
    calls.push({ to, value, data });
    at += 85 + Number(length);
  }
  return calls.length > 0 ? calls : null;
}

/** Once: a second suffix is left for the decoder to refuse. */
function untagged(callData: Hex): Hex {
  return callData.toLowerCase().endsWith(SUFFIX) ? slice(callData, 0, size(callData) - size(ATTRIBUTION_SUFFIX)) : callData;
}

export function operationCalls(callData: string): OperationCall[] | null {
  if (!isHex(callData)) return null;
  const executed = decodeExactly(safe4337Abi, untagged(callData));
  if (executed === null) return null;
  const [to, value, data, operation] = executed.args;
  if (operation === 0) return [{ to: getAddress(to), value, data }];
  if (operation !== 1 || !isAddressEqual(to, MULTI_SEND_CALL_ONLY) || value !== 0n) return null;
  const batch = decodeExactly(multiSendAbi, data);
  return batch === null ? null : unpackMultiSend(batch.args[0]);
}

const sharedSignerAbi = parseAbi(["function configure((uint256 x, uint256 y, uint176 verifiers) signer)"]);

/**
 * `0x` + x ‖ y in lower case, only for the exact callData `keyChangeCallData` builds: a delegatecall runs with the
 * whole Safe's power, so another target, function, value or verifiers, a call, a batch, `executeUserOp` or a byte more
 * is null.
 */
export function keyChangeCallKey(callData: string): Hex | null {
  if (!isHex(callData)) return null;
  const executed = decodeExactly(safe4337Abi, untagged(callData));
  if (executed?.functionName !== "executeUserOpWithErrorString") return null;
  const [to, value, data, operation] = executed.args;
  if (operation !== 1 || !isAddressEqual(to, SAFE_WEBAUTHN_SHARED_SIGNER) || value !== 0n) return null;
  const configured = decodeExactly(sharedSignerAbi, data);
  if (configured === null) return null;
  const [{ x, y, verifiers }] = configured.args;
  return verifiers === BigInt(SAFE_P256_VERIFIERS) ? concat([numberToHex(x, { size: 32 }), numberToHex(y, { size: 32 })]) : null;
}

export type LiveFund = { address: Address; version: FundVersion; currency: Address; dollar: Address | null };

export type Sponsorship = {
  liveFunds: LiveFund[];
  createFundCalls: { to: Address; data: Hex }[];
  /** The only accounts the person's propose may add; none in a fund that already has MAX_MEMBERS members. */
  joinRequests: { fund: Address; account: Address }[];
};

const FUND_CALLS = new Set(["contributeWars", "contributeUsdt", "vote", "execute"]);
const FUND_V2_CALLS = new Set(["contribute", "contributeDollar", "vote", "execute"]);

function takesToken(fund: LiveFund, token: Address): boolean {
  if (fund.version === 1) return isAddressEqual(token, WARS) || isAddressEqual(token, USDT);
  return isAddressEqual(token, fund.currency) || (fund.dollar !== null && isAddressEqual(token, fund.dollar));
}

function isFundCall(data: Hex, fund: LiveFund): boolean {
  if (fund.version === 1) {
    const decoded = decodeExactly(memberFundAbi, data);
    return decoded !== null && FUND_CALLS.has(decoded.functionName);
  }
  const decoded = decodeExactly(fundV2Abi, data);
  if (decoded === null || !FUND_V2_CALLS.has(decoded.functionName)) return false;
  return decoded.functionName !== "contributeDollar" || fund.dollar !== null;
}

/**
 * A fund's own tokens and functions only: the bundler would pay the gas of a call that reverts there (contributeWars on
 * a v2 fund, say) all the same.
 */
function memberCall({ to, data }: OperationCall, liveFunds: LiveFund[]): boolean {
  const fund = liveFunds.find((live) => isAddressEqual(live.address, to));
  if (fund !== undefined) return isFundCall(data, fund);
  const decoded = decodeExactly(erc20Abi, data);
  if (decoded?.functionName !== "approve") return false;
  const spender = liveFunds.find((live) => isAddressEqual(live.address, decoded.args[0]));
  return spender !== undefined && takesToken(spender, to);
}

/**
 * Pasar a pesos. Alone: in a batch, the other calls would ride on it unchecked. The destination isn't checked: this
 * decides what the paymaster pays for, and the browser checks the address for the person.
 */
function cashOutToken(calls: OperationCall[]): Address | null {
  const [only] = calls;
  if (calls.length !== 1 || only === undefined) return null;
  const decoded = decodeExactly(erc20Abi, only.data);
  return decoded?.functionName === "transfer" && decoded.args[1] > 0n ? only.to : null;
}

/**
 * Only an account with an open request to join that fund (`joinRequests`, from the server, never from the browser).
 * Alone: in a batch, the other calls would ride on it unchecked.
 */
function isAddMember(calls: OperationCall[], { liveFunds, joinRequests }: Sponsorship): boolean {
  const [only] = calls;
  if (calls.length !== 1 || only === undefined || !liveFunds.some((fund) => isAddressEqual(fund.address, only.to))) return false;
  // Both versions have it with the same signature: one decoding, whichever contract the fund runs.
  const decoded = decodeExactly(memberFundAbi, only.data);
  if (decoded?.functionName !== "propose") return false;
  const [action, a, b, amount, note] = decoded.args;
  return (
    action === ProposalAction.AddMember &&
    isAddressEqual(b, zeroAddress) &&
    amount === 0n &&
    note === "" &&
    joinRequests.some((request) => isAddressEqual(request.fund, only.to) && isAddressEqual(request.account, a))
  );
}

/**
 * What the paymaster pays for, and nothing else: no open sponsored bundler. A createFund only with the exact target and
 * calldata deployCall built for a frozen draft: its members in order, its votes, the server's agent.
 */
export function checkCalls(
  calls: OperationCall[],
  sponsorship: Sponsorship,
): { ok: true; createsFund: boolean } | { ok: false; status: 403; error: string } {
  const { liveFunds, createFundCalls } = sponsorship;
  const refuse = (error: string) => ({ ok: false, status: 403, error }) as const;
  if (calls.some((call) => call.value !== 0n)) return refuse("Sponsored calls can't send CELO");
  const [only] = calls;
  if (calls.length === 1 && only !== undefined && (isAddressEqual(only.to, FUND_FACTORY) || isAddressEqual(only.to, FUND_FACTORY_V2))) {
    const data = only.data.toLowerCase();
    const isFrozen = (call: { to: Address; data: Hex }) => isAddressEqual(call.to, only.to) && call.data.toLowerCase() === data;
    if (createFundCalls.some(isFrozen)) return { ok: true, createsFund: true };
    return refuse("Only the createFund of a draft you are creating, exactly as it was frozen, is sponsored on the factory");
  }
  const passed = cashOutToken(calls);
  if (passed !== null) {
    const isCurrency = liveFunds.some((fund) => isAddressEqual(fund.currency, passed));
    return isCurrency ? { ok: true, createsFund: false } : refuse("Only the currency of one of your live funds is sponsored to pass out");
  }
  if (isAddMember(calls, sponsorship)) return { ok: true, createsFund: false };
  const refused = calls.find((call) => !memberCall(call, liveFunds));
  if (refused !== undefined) return refuse(`Call not sponsored: ${refused.data.slice(0, 10)} on ${refused.to}`);
  return { ok: true, createsFund: false };
}

/**
 * Times Pimlico's "fast" price, which the client prices at: the rest is room for the price to move before the
 * paymaster signs.
 */
export const MAX_FEE_MULTIPLE = 2n;
/**
 * A first Safe deployment plus FundFactoryV2.createFund, which the web sends, used up to 4.33M gas on the fork: this
 * leaves room for Pimlico's estimate and still caps what it can take.
 */
export const MAX_CREATE_FUND_GAS = 10_000_000n;
/**
 * The heaviest other operation measured on the fork, a first contribution in USDT with the Safe's deployment, used up
 * to 705k gas on a FundV2: nearly three times that leaves room for Pimlico's estimate, and keeps what one operation can
 * take small.
 */
export const MAX_OPERATION_GAS = 2_000_000n;

const QUANTITY = /^0x[0-9a-fA-F]{1,64}$/;

/**
 * What the paymaster signs when it sponsors (pm_getPaymasterData) is the operation with its fees and gas limits, so
 * those are bounded here: a member can't get a signature for an operation that overpays its bundler (itself, if it
 * submits the operation) out of the paymaster's deposit.
 */
export function checkSponsoredGas(
  userOp: unknown,
  fastMaxFeePerGas: bigint,
  maxGas: bigint,
): { ok: true } | { ok: false; status: 400; error: string } {
  const fields = (typeof userOp === "object" && userOp !== null ? userOp : {}) as Record<string, unknown>;
  const quantity = (name: string, optional = false): bigint | undefined => {
    const value = fields[name];
    if (value === undefined && optional) return 0n;
    return typeof value === "string" && QUANTITY.test(value) ? BigInt(value) : undefined;
  };
  const maxFee = quantity("maxFeePerGas");
  const maxPriorityFee = quantity("maxPriorityFeePerGas");
  const gas = [
    quantity("callGasLimit"),
    quantity("verificationGasLimit"),
    quantity("preVerificationGas"),
    quantity("paymasterVerificationGasLimit", true),
    quantity("paymasterPostOpGasLimit", true),
  ];
  if (maxFee === undefined || maxPriorityFee === undefined || gas.includes(undefined)) {
    return { ok: false, status: 400, error: "Fees and gas limits must be hex quantities" };
  }
  if (maxPriorityFee > maxFee) return { ok: false, status: 400, error: "maxPriorityFeePerGas above maxFeePerGas" };
  if (maxFee > MAX_FEE_MULTIPLE * fastMaxFeePerGas) return { ok: false, status: 400, error: "maxFeePerGas too high" };
  if ((gas as bigint[]).reduce((sum, limit) => sum + limit, 0n) > maxGas) return { ok: false, status: 400, error: "Gas limits too high" };
  return { ok: true };
}

/** An EntryPoint nonce has its key in the upper 192 bits, its sequence in the lower 64. */
function operationNonce(userOp: unknown): bigint | undefined {
  const nonce = typeof userOp === "object" && userOp !== null ? (userOp as { nonce?: unknown }).nonce : undefined;
  return typeof nonce === "string" && QUANTITY.test(nonce) ? BigInt(nonce) : undefined;
}

/** A fund's dollar is the one the agent's table gives its currency, which the web always creates a fund with. */
async function sponsorshipOf(db: Db, userId: string, agent: () => Address): Promise<Sponsorship> {
  const live = await db
    .select({ address: funds.address, version: funds.version, currency: funds.currency })
    .from(memberships)
    .innerJoin(funds, eq(funds.id, memberships.fundId))
    .where(and(eq(memberships.userId, userId), eq(funds.status, "live"), isNotNull(funds.address)));
  let createFundCalls: Sponsorship["createFundCalls"];
  try {
    createFundCalls = await frozenCreateFunds(db, userId, agent);
  } catch (error) {
    // A wrong agent key, say: no createFund is sponsored meanwhile, and a member's contributions and votes go on.
    console.error(`No createFund is sponsored for now: ${shortMessage(error)}`);
    createFundCalls = [];
  }
  const liveFunds = live.map(({ address, version, currency }): LiveFund => {
    const token = getAddress(currency);
    return { address: getAddress(address!), version, currency: token, dollar: currencyOf(token)?.dollar?.token ?? null };
  });
  return { liveFunds, createFundCalls, joinRequests: await sponsoredJoinRequests(db, userId) };
}

/** Refused if the price can't be read, rather than signed blind. Nothing to check without a reader, as on the fork. */
async function checkGasNow(userOp: unknown, fastMaxFeePerGas: (() => Promise<bigint>) | null, maxGas: bigint) {
  if (fastMaxFeePerGas === null) return { ok: true } as const;
  let price: bigint;
  try {
    price = await fastMaxFeePerGas();
  } catch {
    return { ok: false, status: 502, error: "Couldn't read the current gas price" } as const;
  }
  return checkSponsoredGas(userOp, price, maxGas);
}

/**
 * Only a member of a live fund, or the creator of a draft deployCall froze to `deploying` before the browser asks for
 * anything, is sponsored: a stranger who makes an account and a draft gets nothing paid. A key change needs no fund,
 * and goes only to the pending passkey this session made or proved, never to a key the browser names.
 */
export async function authorizeBundlerRequest(
  db: Db,
  user: { id: string; account: Address; keyChangeKey: Hex | null } | null,
  body: unknown,
  sponsorshipPolicyId: string,
  fastMaxFeePerGas: (() => Promise<bigint>) | null,
  agent: () => Address,
  createFundDailyLimit: number,
): Promise<BundlerCheck> {
  const check = checkBundlerRequest(body, user?.account ?? null, sponsorshipPolicyId);
  if (!check.ok || user === null) return check; // Without a user the check never passes.
  const { method, params } = check.request;
  if (!WITH_USER_OP.has(method)) {
    if (user.keyChangeKey !== null) return check; // Changing their passkey, in a fund or not: the price, then the receipt.
    const [membership] = await db.select({ fundId: memberships.fundId }).from(memberships).where(eq(memberships.userId, user.id)).limit(1);
    return membership === undefined ? { ok: false, status: 403, error: "Only members of a fund use the bundler" } : check;
  }
  const callData = (params[0] as { callData: string }).callData; // A string: checkBundlerRequest saw its tag.
  const keyChange = keyChangeCallKey(callData);
  if (keyChange !== null) {
    if (user.keyChangeKey === null || keyChange !== user.keyChangeKey.toLowerCase()) {
      return { ok: false, status: 403, error: "Only a key change to the passkey this session made or proved is sponsored" };
    }
    if (method !== "pm_getPaymasterData") return check;
    const gas = await checkGasNow(params[0], fastMaxFeePerGas, MAX_OPERATION_GAS);
    return gas.ok ? check : gas;
  }
  const sponsorship = await sponsorshipOf(db, user.id, agent);
  if (sponsorship.liveFunds.length === 0 && sponsorship.createFundCalls.length === 0) {
    return { ok: false, status: 403, error: "Only members of a live fund, and the creator of a fund being created, are sponsored" };
  }
  const calls = operationCalls(callData);
  if (calls === null) return { ok: false, status: 403, error: "Only a Safe's calls, one or a MultiSendCallOnly batch, are sponsored" };
  const allowed = checkCalls(calls, sponsorship);
  if (!allowed.ok) return allowed;
  // The web sends a createFund on nonce key 0, the only key whose nonces are counted below.
  const nonce = allowed.createsFund ? operationNonce(params[0]) : undefined;
  if (allowed.createsFund && nonce === undefined) return { ok: false, status: 400, error: "The nonce must be a hex quantity" };
  if (nonce !== undefined && nonce >> 64n !== 0n) return { ok: false, status: 403, error: "A createFund is sponsored only on EntryPoint nonce key 0" };

  if (method !== "pm_getPaymasterData") return check;
  const gas = await checkGasNow(params[0], fastMaxFeePerGas, allowed.createsFund ? MAX_CREATE_FUND_GAS : MAX_OPERATION_GAS);
  if (!gas.ok) return gas;
  // Counted only here, after the gas check: estimating, stubbing and sending sign nothing. It caps a creator's
  // createFunds however long a draft stays `deploying`, which lasts until their browser reports the receipt.
  if (nonce !== undefined && !(await claimCreateFundNonce(db, user.id, nonce, createFundDailyLimit))) {
    return {
      ok: false,
      status: 403,
      error: `No more createFunds are sponsored for this account (${MAX_CREATE_FUND_NONCES} at most, ever) or today (${createFundDailyLimit} at most, among everyone)`,
    };
  }
  return check;
}

/**
 * A paymaster stub that says it's final (ERC-7677 `isFinal`) would make viem skip pm_getPaymasterData and send with the
 * stub's data: a sponsorship signed without the gas and fee checks. Only the checked pm_getPaymasterData may sign.
 */
export function checkBundlerAnswer(method: string, text: string): { ok: true } | { ok: false; status: 502; error: string } {
  if (method !== "pm_getPaymasterStubData") return { ok: true };
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    return { ok: true }; // Not JSON: viem fails on it by itself.
  }
  const result = typeof answer === "object" && answer !== null ? (answer as { result?: unknown }).result : undefined;
  const isFinal = typeof result === "object" && result !== null && (result as { isFinal?: unknown }).isFinal === true;
  return isFinal ? { ok: false, status: 502, error: "The paymaster's stub must not be final" } : { ok: true };
}

export function isKeyChangeSend(request: BundlerRequest): boolean {
  return request.method === "eth_sendUserOperation" && keyChangeCallKey((request.params[0] as { callData: string }).callData) !== null; // Checked: a tagged operation.
}

/**
 * The hash EntryPoint v0.7 gives `userOp` on Celo, the one a bundler answers its eth_sendUserOperation with; the
 * signature isn't part of it.
 */
export function userOperationHash(userOp: unknown): Hash | null {
  try {
    const userOperation = formatUserOperation(userOp as RpcUserOperation<"0.7">) as UserOperation<"0.7">;
    return getUserOperationHash({ chainId: 42220, entryPointAddress: entryPoint07Address, entryPointVersion: "0.7", userOperation });
  } catch {
    return null;
  }
}

/**
 * Not a gateway's 5xx, nor an answer that isn't JSON: those say nothing for sure, and the operation may have gone in.
 */
export function refusedByBundler({ status, text }: { status: number; text: string }): boolean {
  if (status >= 500) return false;
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    return false;
  }
  return typeof answer === "object" && answer !== null && "error" in answer && !("result" in answer);
}
