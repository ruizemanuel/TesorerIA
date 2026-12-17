import { withAttribution } from "@celo/attribution-tags";
import { ATTRIBUTION_CODE, ATTRIBUTION_SUFFIX } from "@tesoreria/wallet";
import { type Hex, type Transport, concat, createPublicClient, createWalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import type { AgentSigner } from "./signer";

/**
 * Anvil can't decode CIP-64 transactions (anvil 1.8.5, `--celo` included), so this signer pays gas in CELO; the data
 * and the attribution suffix are the same. Never use it on mainnet.
 */
export function forkSigner(privateKey: Hex, transport: Transport): AgentSigner {
  const account = privateKeyToAccount(privateKey);
  const wallet = createWalletClient({ account, chain: celo, transport }).extend(withAttribution(ATTRIBUTION_CODE));
  const client = createPublicClient({ chain: celo, transport });
  return {
    address: account.address,
    send: ({ to, data }) => wallet.sendTransaction({ to, data }),
    estimate: async ({ to, data }) => {
      const gas = await client.estimateGas({ account, to, data: concat([data, ATTRIBUTION_SUFFIX]) });
      const { maxFeePerGas } = await client.estimateFeesPerGas();
      return { gas, maxFeePerGas, maxCost: gas * maxFeePerGas };
    },
  };
}
