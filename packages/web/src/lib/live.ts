import { RPC_LOG_RANGE } from "@tesoreria/agent";

export const LOOK_EVERY_MS = 15_000;
/** Expenses others enter aren't on the chain, so a page back after this long is refreshed anyway. */
export const RETURN_REFRESH_MS = 60_000;

/**
 * At most the last RPC_LOG_RANGE blocks, all a public node answers at once: older ones were read by earlier looks, or
 * the page was away and comes back with a refresh.
 */
export function logRange(shown: bigint, latest: bigint): { fromBlock: bigint; toBlock: bigint } | null {
  if (latest <= shown) return null;
  const oldest = latest - RPC_LOG_RANGE + 1n;
  return { fromBlock: shown + 1n > oldest ? shown + 1n : oldest, toBlock: latest };
}

/**
 * Each look reads from `shown` again, so a refresh whose server read the chain before the event (its node can be a few
 * seconds behind) is followed by another.
 */
export async function checkForNews({
  shown,
  cameBackAfterMs,
  latestBlock,
  logsBetween,
}: {
  shown: bigint;
  cameBackAfterMs?: number;
  latestBlock: () => Promise<bigint>;
  logsBetween: (range: { fromBlock: bigint; toBlock: bigint }) => Promise<readonly { blockNumber: bigint | null }[]>;
}): Promise<boolean> {
  if (cameBackAfterMs !== undefined && cameBackAfterMs >= RETURN_REFRESH_MS) return true;
  const range = logRange(shown, await latestBlock());
  if (range === null) return false;
  const logs = await logsBetween(range);
  return logs.some((log) => log.blockNumber !== null && log.blockNumber > shown);
}
