import { type FundSnapshot, fundV2Abi } from "@tesoreria/agent";
import type { PublicClient } from "viem";
import { memberFundAbi } from "./fund-abi";

/**
 * Version 2 reads `balanceInCurrency`, since FundV2 has no `balanceInWars`. A version 2 fund with no dollar never reads
 * a pool for it.
 */
export function readBalance(client: Pick<PublicClient, "readContract">, snapshot: FundSnapshot): Promise<bigint> {
  const at = { address: snapshot.address, blockNumber: snapshot.block } as const;
  return snapshot.version === 2
    ? client.readContract({ ...at, abi: fundV2Abi, functionName: "balanceInCurrency" })
    : client.readContract({ ...at, abi: memberFundAbi, functionName: "balanceInWars" });
}
