export const RETRY_DELAYS_MS = [2_000, 8_000, 30_000] as const;
/**
 * Long enough for all three tries to count when the node hangs: each try then takes about 41 s to fail, and the third
 * ends some 160 s after the first.
 */
export const RETRY_WINDOW_MS = 600_000;

export function nextRetryDelay(tries: readonly number[], now: number): number | null {
  const recent = tries.filter((at) => now - at < RETRY_WINDOW_MS).length;
  return RETRY_DELAYS_MS[recent] ?? null;
}
