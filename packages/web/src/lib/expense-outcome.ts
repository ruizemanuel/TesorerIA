import type { Messages } from "./i18n/messages";

export function expenseOutcome(status: string, m: Messages): string {
  // The status comes from the server: a word that is none of ours (even "constructor") is the expense not looked at yet.
  const outcomes: Record<string, string> = m.outcome;
  return Object.hasOwn(outcomes, status) ? outcomes[status]! : m.outcome.new;
}
