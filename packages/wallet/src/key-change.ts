import { type Address, type Hash, type Hex, concat, encodeFunctionData, hexToBigInt, parseAbi, slice } from "viem";
import type { BundlerClient, SmartAccount } from "viem/account-abstraction";
import { readContract } from "viem/actions";
import { type CeloClient, SAFE_P256_VERIFIERS } from "./account";
import { ATTRIBUTION_SUFFIX } from "./attribution";
import { type SendTaggedCallsResult, waitForSentOperation } from "./send";

/**
 * Keeps the passkey's public key in the Safe's own storage. `configure` runs only by delegatecall and has no other
 * restriction, so a Safe changes its key by delegatecalling it from one of its own operations.
 */
export const SAFE_WEBAUTHN_SHARED_SIGNER: Address = "0x94a4F6affBd8975951142c3999aEAB7ecee555c2";

export type SafeKey = { x: bigint; y: bigint; verifiers: bigint };

const sharedSignerAbi = parseAbi([
  "function configure((uint256 x, uint256 y, uint176 verifiers) signer)",
  "function getConfiguration(address account) view returns ((uint256 x, uint256 y, uint176 verifiers) signer)",
]);
const safe4337Abi = parseAbi([
  "function executeUserOpWithErrorString(address to, uint256 value, bytes data, uint8 operation)",
]);

const PUBLIC_KEY_SHAPE = /^0x[0-9a-fA-F]{128}$/;

export function safeKeyOf(publicKey: Hex): SafeKey {
  // The exact shape, not `size()`: viem rounds an odd number of digits up, so 127 would pass for 64 bytes and shift y.
  if (!PUBLIC_KEY_SHAPE.test(publicKey)) {
    throw new Error("A passkey's public key is 64 bytes: x and y, 32 bytes each, with no 04 prefix");
  }
  return {
    x: hexToBigInt(slice(publicKey, 0, 32)),
    y: hexToBigInt(slice(publicKey, 32, 64)),
    verifiers: BigInt(SAFE_P256_VERIFIERS),
  };
}

export function isSafeKey(key: SafeKey, publicKey: Hex): boolean {
  const expected = safeKeyOf(publicKey);
  return key.x === expected.x && key.y === expected.y && key.verifiers === expected.verifiers;
}

export function keyChangeCallData(publicKey: Hex): Hex {
  const configure = encodeFunctionData({ abi: sharedSignerAbi, functionName: "configure", args: [safeKeyOf(publicKey)] });
  const execute = encodeFunctionData({
    abi: safe4337Abi,
    functionName: "executeUserOpWithErrorString",
    args: [SAFE_WEBAUTHN_SHARED_SIGNER, 0n, configure, 1],
  });
  return concat([execute, ATTRIBUTION_SUFFIX]);
}

/** A Safe that is not deployed yet, or never set up, reads as all zeros. */
export async function readSafeKey(client: CeloClient, account: Address): Promise<SafeKey> {
  const { x, y, verifiers } = await readContract(client, {
    address: SAFE_WEBAUTHN_SHARED_SIGNER,
    abi: sharedSignerAbi,
    functionName: "getConfiguration",
    args: [account],
  });
  return { x, y, verifiers };
}

/**
 * Signed with the passkey `account` has now. If the Safe is not deployed, the operation deploys it first, with its
 * original key, and changes the key in the same go.
 */
export async function sendKeyChange({
  bundlerClient,
  account,
  publicKey,
  timeout,
  onSent,
}: {
  bundlerClient: BundlerClient;
  account: SmartAccount;
  publicKey: Hex;
  timeout?: number;
  onSent?: (userOpHash: Hash) => Promise<void> | void;
}): Promise<SendTaggedCallsResult> {
  const userOpHash = await bundlerClient.sendUserOperation({
    account,
    callData: keyChangeCallData(publicKey),
    // viem adds a `dataSuffix` to the callData it is given (a tagged client has one by default), unless the client's
    // fee hook happens to hand the callData back as it came. An empty one leaves it as it is in every case: the
    // suffix once, which is all the bundler's gate reads.
    dataSuffix: "0x",
  });
  return waitForSentOperation({ bundlerClient, userOpHash, timeout, onSent });
}
