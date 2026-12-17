import { expenseOutcome } from "./expense-outcome";
import { downToCentavo, formatMoney } from "./format";
import type { Messages } from "./i18n/messages";

export type ExpenseKind = "agreed" | "other" | "give-back";

export function expenseFields(kind: string, m: Messages) {
  const e = m.expense;
  return kind === "give-back"
    ? { amountLabel: e.giveBackAmountLabel, noteLabel: e.giveBackNoteLabel, notePlaceholder: e.giveBackNotePlaceholder, submit: e.giveBackSubmit }
    : { amountLabel: e.amountLabel, noteLabel: e.noteLabel, notePlaceholder: e.notePlaceholder, submit: e.submit };
}

export function panelOutcome(kind: string, status: string, m: Messages): string {
  return kind === "give-back" && status === "proposed" ? m.expense.giveBackProposed : expenseOutcome(status, m);
}

/** Null where there's nothing to say: version 1 has neither limit. */
export function expenseLimits(
  kind: string,
  { proposalsLeft, giveBackMax }: { proposalsLeft: number | null; giveBackMax: bigint | null },
  m: Messages,
): { quota: string | null; giveBackMax: string | null } {
  const e = m.expense;
  const voted = kind === "other" || kind === "give-back";
  return {
    quota: !voted || proposalsLeft === null ? null : proposalsLeft > 0 ? e.proposalsLeft(proposalsLeft) : e.noProposalsLeft,
    giveBackMax: kind !== "give-back" || giveBackMax === null ? null : e.giveBackMax(formatMoney(downToCentavo(giveBackMax), m)),
  };
}
