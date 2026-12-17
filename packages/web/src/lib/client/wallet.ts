import { type Call, type SendTaggedCallsResult, createMemberAccount, createPimlicoBundlerClient, sendTaggedCalls } from "@tesoreria/wallet";
import { type Address, type Hash, type Hex, createPublicClient, http } from "viem";
import { UserOperationReceiptNotFoundError, createBundlerClient, toWebAuthnAccount } from "viem/account-abstraction";
import { celo } from "viem/chains";
import type { OperationToken } from "../operations";
import type { Api } from "./api";
import { OnItsWayError, UserFacingError } from "./errors";

export type KeyChange = {
  due: boolean;
  pending: { id: string; rpId: string; publicKey: Hex } | null;
  ready: boolean;
  onItsWay: boolean;
};
export type Me = { name: string; account: Address; credential: { id: string; publicKey: Hex; rpId: string }; keyChange: KeyChange };
/** A key change cut halfway could leave a member with no active passkey. */
type MeAnswer = Omit<Me, "credential"> & { credential?: Me["credential"] | null };
export type OperationInfo = {
  kind: "create-fund" | "contribute" | "vote" | "execute" | "cash-out" | "propose";
  fund?: Address;
  amount?: bigint;
  token?: OperationToken;
  draftId?: string;
};

export function celoBrowserClient() {
  return createPublicClient({ chain: celo, transport: http(process.env.NEXT_PUBLIC_CELO_RPC_URL ?? "https://forno.celo.org") });
}

export async function loadMe(api: Api): Promise<Me> {
  const me = await api.get<MeAnswer>("/api/me");
  if (!me.credential) throw new UserFacingError({ key: "generic" });
  return me as Me;
}

/** Above the 30 s /api/bundler waits for Pimlico: if the browser gave up first, an operation Pimlico accepted would look unsent and invite a second one. */
const BUNDLER_TIMEOUT_MS = 45_000;

/** The bundler, through /api/bundler: the only door to it. */
function bundlerTransport() {
  return http(new URL("/api/bundler", window.location.origin).toString(), { timeout: BUNDLER_TIMEOUT_MS });
}

type BrowserClient = ReturnType<typeof celoBrowserClient>;

/**
 * Signs for the passkey's own site. The address is given, not derived from the passkey: once the key was changed,
 * the passkey no longer derives it. Another passkey of the person can't sign by mistake: the browser is asked for
 * this one only.
 */
export function memberAccount(me: Me, client: BrowserClient, onSigned?: () => void) {
  const passkey = toWebAuthnAccount({ credential: me.credential, rpId: me.credential.rpId });
  // The Safe signs by asking its owner to `sign`: when that returns, the person has confirmed.
  const owner: typeof passkey = {
    ...passkey,
    async sign(parameters) {
      const signed = await passkey.sign(parameters);
      onSigned?.();
      return signed;
    },
  };
  return createMemberAccount({ client, owner, address: me.account });
}

export function memberBundlerClient(client: BrowserClient) {
  return createPimlicoBundlerClient({
    client,
    transport: bundlerTransport(),
    sponsorshipPolicyId: "set by the server",
  });
}

/**
 * The operation is recorded before its receipt, so it shows "en camino" and is never sent twice. `nonce` pins a
 * createFund's EntryPoint nonce for the resend of one that never came back, so both can't land.
 */
export async function sendCalls(
  api: Api,
  me: Me,
  calls: Call[],
  info: OperationInfo,
  onSigned?: () => void,
  nonce?: bigint,
): Promise<SendTaggedCallsResult> {
  const client = celoBrowserClient();
  const account = await memberAccount(me, client, onSigned);
  const bundlerClient = memberBundlerClient(client);

  // A createFund goes on nonce key 0, read here so the record keeps it: the server releases one that never came
  // back only while the chain still has that nonce. Anything else lets viem pick a fresh key per operation, so a
  // contribution and a vote can be out at the same time.
  const useNonce = info.kind === "create-fund" ? (nonce ?? (await nonceOf(account))) : nonce;
  const record = (userOpHash: Hash) =>
    api.post("/api/operations", { ...info, amount: info.amount?.toString(), nonce: useNonce?.toString(), userOpHash });
  let sent = undefined as Hash | undefined;
  let result: SendTaggedCallsResult;
  try {
    result = await sendTaggedCalls({
      bundlerClient,
      account,
      calls,
      nonce: useNonce,
      onSent: async (userOpHash) => {
        sent = userOpHash;
        await record(userOpHash);
      },
    });
  } catch (error) {
    if (sent === undefined) throw error;
    // It is out, and either its receipt didn't come or it isn't recorded. Try to record it again and don't invite a retry.
    await record(sent).catch(() => {});
    throw new OnItsWayError({ cause: error });
  }
  if (result.unrecorded !== undefined) await record(result.userOpHash).catch(() => {});
  await recordDone(api, result);
  if (!result.success) throw new UserFacingError({ key: "notCompleted" });
  return result;
}

/**
 * The operation landed: a receipt without a block (viem reads null, whatever its type says), or a server that doesn't
 * answer, must not fail it.
 */
export async function recordDone(api: Api, result: SendTaggedCallsResult): Promise<void> {
  await api.post("/api/operations/done", {
    userOpHash: result.userOpHash,
    transactionHash: result.transactionHash,
    blockNumber: result.blockNumber?.toString(),
    success: result.success,
  }).catch(() => {});
}

async function nonceOf(account: Awaited<ReturnType<typeof createMemberAccount>>): Promise<bigint> {
  if (account.getNonce === undefined) throw new Error("The account can't tell its nonce");
  return account.getNonce({ key: 0n });
}

/** While the operation isn't included it throws "en camino", so nothing is sent again in the meantime. */
export async function settleOperation(api: Api, userOpHash: Hash): Promise<void> {
  const bundlerClient = createBundlerClient({ transport: bundlerTransport() });
  let receipt: Awaited<ReturnType<typeof bundlerClient.getUserOperationReceipt>>;
  try {
    receipt = await bundlerClient.getUserOperationReceipt({ hash: userOpHash });
  } catch (error) {
    if (error instanceof UserOperationReceiptNotFoundError) throw new OnItsWayError({ cause: error });
    throw error;
  }
  await api.post("/api/operations/done", {
    userOpHash,
    transactionHash: receipt.receipt.transactionHash,
    blockNumber: receipt.receipt.blockNumber?.toString(), // Null if the receipt has none: the server takes it without.
    success: receipt.success,
  });
}
