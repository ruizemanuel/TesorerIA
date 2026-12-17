/** Celo's first block as an L2: from it on, exactly one block per second. */
export const CELO_L2_FIRST_BLOCK = 31_056_500n;
const WEEK = 604_800n;

export type BlockClock = { block: bigint; timestamp: bigint };

export function blockTime(block: bigint, clock: BlockClock): Date {
  if (block < CELO_L2_FIRST_BLOCK) throw new Error(`Block ${block} is before Celo's L2 blocks`);
  return new Date(Number(clock.timestamp - (clock.block - block)) * 1000);
}

/** As Fund.currentWeek counts it. */
export function weekAt(date: Date, startTime: bigint): bigint {
  return (BigInt(Math.floor(date.getTime() / 1000)) - startTime) / WEEK;
}
