import { toKernelSmartAccount, toSafeSmartAccount } from "permissionless/accounts";
import type { Address, Chain, Client, JsonRpcAccount, LocalAccount, Transport } from "viem";
import { type SmartAccount, type WebAuthnAccount, entryPoint07Address } from "viem/account-abstraction";

export type AccountKind = "safe" | "kernel";

/** viem reads `chain` for the nonce key. */
export type CeloClient = Client<Transport, Chain, JsonRpcAccount | LocalAccount | undefined>;

/**
 * The P-256 precompile (0x100) in the top 16 bits and Safe's FCLP256Verifier as fallback in the low 160.
 * Part of the Safe init code: changing it changes every member's address.
 */
export const SAFE_P256_VERIFIERS = "0x0100A86e0054C51E4894D88762a017ECc5E5235f5DBA" as Address;

const entryPoint = { address: entryPoint07Address, version: "0.7" } as const;

/** A Safe whose passkey was changed keeps its address, which its current key doesn't derive: pass it as `address`. */
export function createMemberAccount({
  client,
  owner,
  kind = "safe",
  address,
}: {
  client: CeloClient;
  owner: WebAuthnAccount;
  kind?: AccountKind;
  address?: Address;
}): Promise<SmartAccount> {
  if (kind === "kernel") {
    // 0.3.1 is the Kernel version with the patched WebAuthn validator.
    return toKernelSmartAccount({ client, owners: [owner], version: "0.3.1", entryPoint });
  }
  return toSafeSmartAccount({
    client,
    owners: [owner],
    ...(address === undefined ? {} : { address }),
    version: "1.4.1",
    entryPoint,
    safeP256VerifierAddress: SAFE_P256_VERIFIERS,
  });
}
