import { type Address, type PublicClient, erc20Abi } from "viem";
import { waitForBlock } from "./read-your-writes";

/** Its detail is the receipt's block, or undefined when the receipt had none. */
export const ACCOUNT_CHANGED = "tesoreria:account-changed";

export type Balances = { currency: bigint; dollar: bigint };
export type AccountTokens = { currency: Address; dollar: Address | null };
export type BalanceClient = Pick<PublicClient, "readContract" | "getBlockNumber">;

/**
 * `onRead` gets null when a read failed, so whoever shows it keeps the last. After a change it waits for the node to
 * have its block (Forno can be a block or two behind the bundler), skips the routine looks meanwhile, and drops any
 * read begun before it: a pass's old balance must never come back after it, or the panel would offer it again.
 */
export function accountReader(client: BalanceClient, account: Address, tokens: AccountTokens, onRead: (balances: Balances | null) => void) {
  let changes = 0;
  let waiting = false;
  let stopped = false;

  const read = async (generation: number) => {
    let balances: Balances | null;
    try {
      const [currency, dollar] = await Promise.all([
        client.readContract({ address: tokens.currency, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
        tokens.dollar === null ? 0n : client.readContract({ address: tokens.dollar, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
      ]);
      balances = { currency, dollar };
    } catch {
      balances = null;
    }
    if (!stopped && generation === changes) onRead(balances);
  };

  return {
    look: (): Promise<void> => (waiting ? Promise.resolve() : read(changes)),
    changed: async (block: bigint | undefined, sleep?: (ms: number) => Promise<void>): Promise<void> => {
      const generation = ++changes;
      waiting = true;
      if (block !== undefined) await waitForBlock(client, block, sleep);
      if (generation !== changes) return; // A later change took over.
      waiting = false;
      await read(generation);
    },
    stop: (): void => {
      stopped = true;
    },
  };
}
