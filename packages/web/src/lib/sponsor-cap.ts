/**
 * Pimlico words a cap reached as it did to every pm_getPaymasterData of an account that had used its 30 operations
 * on 14/11/2026: "sponsorshipPolicy perUserMaximumOpCount reached" (code -32602). Only that cap has been seen.
 * Trying again doesn't help until the cap resets or is raised.
 */
export function sponsorCapIn(message: string): string | null {
  return /\bsponsorshipPolicy (\w+) reached\b/.exec(message)?.[1] ?? null;
}

export function isAccountCap(cap: string): boolean {
  return cap.startsWith("perUser");
}
