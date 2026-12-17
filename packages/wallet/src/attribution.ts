import { type TxClient, toDataSuffix, verifyUserOps } from "@celo/attribution-tags";
import type { Address, Hash, Hex } from "viem";

export const ATTRIBUTION_CODE = "celo_fbe4d00a2cb4";

export const ATTRIBUTION_SUFFIX: Hex = toDataSuffix(ATTRIBUTION_CODE);

/**
 * `verifyTx` is not enough: in a shared bundle it returns only the first tagged operation, which may belong to
 * another project. `null` means "unknown, try again", never "not attributed".
 */
export async function isUserOpAttributed({
  client,
  hash,
  sender,
}: {
  client: TxClient;
  hash: Hash;
  sender: Address;
}): Promise<boolean | null> {
  const userOps = await verifyUserOps({ client, hash });
  if (userOps === null) return null;
  return userOps.some(
    (userOp) =>
      userOp.sender.toLowerCase() === sender.toLowerCase() &&
      (userOp.attribution?.codes.includes(ATTRIBUTION_CODE) ?? false),
  );
}
