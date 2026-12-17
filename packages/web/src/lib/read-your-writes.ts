import type { PublicClient } from "viem";

export const BLOCK_LOOKS = 6;
export const BLOCK_LOOK_EVERY_MS = 1_000;
/**
 * A node that far behind won't catch up in a few seconds, and the block comes from a browser, which could report any.
 */
export const MAX_BLOCKS_AHEAD = 60n;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Forno can be a block or two behind the bundler that gave the browser the receipt. A read that gives up goes ahead
 * anyway: the screen's own looks or the next heartbeat catch up.
 */
export async function waitForBlock(
  client: Pick<PublicClient, "getBlockNumber">,
  block: bigint,
  sleep: (ms: number) => Promise<void> = pause,
): Promise<boolean> {
  for (let look = 1; look <= BLOCK_LOOKS; look++) {
    let head: bigint;
    try {
      head = await client.getBlockNumber({ cacheTime: 0 });
    } catch {
      return false;
    }
    if (head >= block) return true;
    if (block - head > MAX_BLOCKS_AHEAD) return false;
    if (look < BLOCK_LOOKS) await sleep(BLOCK_LOOK_EVERY_MS);
  }
  return false;
}
