import { type Address, type Hash, type Hex, formatUnits, isAddressEqual } from "viem";
import { Action } from "./abi";
import type { FundEvent } from "./events";
import { type FundSnapshot, proposalQuota } from "./fund";
import { type DailyActivity, MAX_NOTE_LENGTH, fundCurrency, reimbursementLimits } from "./limits";
// Type only: run.ts imports this file.
import type { WaitCode } from "./run";

/** `member` is the account that entered it, never an address typed by someone or written by the model. */
export type Expense = {
  member: Address;
  amount: bigint;
  kind: "agreed" | "other" | "give-back";
  ref: Hex;
  note: string;
  enteredAt: bigint;
};

export type ExpenseDecision =
  | { kind: "reimburse"; member: Address; amount: bigint; ref: Hex }
  | { kind: "propose-payment"; member: Address; amount: bigint; note: string; reason: string }
  | { kind: "propose-give-back"; member: Address; amount: bigint; note: string; reason: string }
  | { kind: "proposed"; transactionHash: Hash; reason: string }
  | { kind: "wait"; reason: string; code?: WaitCode }
  | { kind: "reject"; reason: string };

function clip(note: string): string {
  return [...note.trim()].slice(0, MAX_NOTE_LENGTH).join("");
}

/**
 * Less than half a centavo (every currency in the table has 18 decimals): the screen shows the balance rounded to the
 * centavo, so an expense of what it said the fund holds can be up to this much more than the fund does.
 */
const CURRENCY_SPECK = 5n * 10n ** 15n;

/** Paying the amount as entered would fail on chain for a difference nobody can see. */
function payable(amount: bigint, held: bigint): bigint {
  return held > 0n && amount > held && amount - held < CURRENCY_SPECK ? held : amount;
}

/** Five minutes for the server's clock and the chain's to disagree, at Celo's block a second. */
const ENTRY_MARGIN_BLOCKS = 300n;

/**
 * A send that threw after the node took it, retried: the contract keeps no ref for proposals, so it's told by what it
 * pays, from about the block the expense was entered in, and never in a transaction `claimed` for another expense. The
 * amount may be up to CURRENCY_SPECK less (`payable`): amounts are entered in centavos, so another's is a centavo away.
 */
function earlierProposal(
  events: readonly FundEvent[],
  {
    fund,
    action,
    member,
    amount,
    note,
    enteredAt,
    now,
    claimed,
  }: { fund: FundSnapshot; action: number; member: Address; amount: bigint; note: string; enteredAt: bigint; now: bigint; claimed: readonly Hash[] },
): FundEvent | undefined {
  const since = fund.block - (now > enteredAt ? now - enteredAt : 0n) - ENTRY_MARGIN_BLOCKS;
  const taken = new Set(claimed.map((hash) => hash.toLowerCase()));
  return events.find(
    (e) =>
      e.eventName === "ProposalCreated" &&
      !taken.has(e.transactionHash.toLowerCase()) &&
      e.blockNumber >= since &&
      e.args.action === action &&
      isAddressEqual(e.args.proposer, fund.agent) &&
      isAddressEqual(e.args.a, member) &&
      e.args.amount <= amount &&
      amount - e.args.amount < CURRENCY_SPECK &&
      e.args.note === note,
  );
}

const BPS = 10_000n;

/** What a conversion credits is `pendingValue` less the fee, as in the contract. */
function giveBackAboveContributed(fund: FundSnapshot, member: Address, amount: bigint): ExpenseDecision | null {
  const i = fund.members.indexOf(member);
  const contributed = fund.contributed[i] ?? 0n;
  if (amount <= contributed) return null;
  const pendingValue = fund.pendingValue[i] ?? 0n;
  const coming = pendingValue - (pendingValue * BigInt(fund.feeBps)) / BPS;
  if (amount <= contributed + coming) {
    return { kind: "wait", reason: "The member's pending dollars have to be converted first: it's above what they have contributed so far" };
  }
  const { symbol, decimals } = fundCurrency(fund);
  // Rounded down to the centavo: the figure is never more than there is.
  const most = formatUnits((contributed + coming) / 10n ** BigInt(decimals - 2), 2);
  return { kind: "reject", reason: `Above what the member contributed and has pending: they can ask for at most ${most} ${symbol}` };
}

export function decideExpense({
  expense,
  fund,
  events,
  today,
  now,
  claimed = [],
}: {
  expense: Expense;
  fund: FundSnapshot;
  /** The fund's whole history: the contract doesn't stop a second reimbursement with the same `ref`. */
  events: readonly FundEvent[];
  today: DailyActivity;
  /** Unix seconds. */
  now: bigint;
  /** The transactions the web app recorded for the fund's other expenses: a proposal made in one of them is never this expense's. */
  claimed?: readonly Hash[];
}): ExpenseDecision {
  if (fund.closed) return { kind: "reject", reason: "The fund is closed" };
  const member = fund.members.find((m) => isAddressEqual(m, expense.member));
  if (member === undefined) return { kind: "reject", reason: "Only members get money back" };
  const { ref } = expense;
  if (expense.amount <= 0n) return { kind: "reject", reason: "The amount must be more than zero" };
  const amount = payable(expense.amount, fund.currencyBalance);
  const earlier = events.find(
    (e) => e.eventName === "Reimbursement" && e.args.ref.toLowerCase() === ref.toLowerCase(),
  );
  if (earlier !== undefined) {
    return { kind: "reject", reason: `Already reimbursed, in transaction ${earlier.transactionHash}` };
  }

  const giveBack = fund.version === 2 && expense.kind === "give-back";
  // In order: a proposal that already went out is this expense's, whatever the quota says now (it may have taken the
  // last place); then what a give-back may ask for; then the quota.
  const propose = (reason: string): ExpenseDecision => {
    const note = clip(expense.note);
    const action = giveBack ? Action.GiveBack : Action.Pay;
    const proposed = earlierProposal(events, { fund, action, member, amount: expense.amount, note, enteredAt: expense.enteredAt, now, claimed });
    if (proposed !== undefined) {
      const { transactionHash } = proposed;
      return { kind: "proposed", transactionHash, reason: `Already proposed, in transaction ${transactionHash}` };
    }
    if (giveBack) {
      const over = giveBackAboveContributed(fund, member, amount);
      if (over !== null) return over;
    }
    if (proposalQuota(fund, events, member)?.left === 0) {
      return {
        kind: "wait",
        code: "proposal-quota",
        reason: "The agent's proposals for this week are shared among the members and none is left for this one: it will be proposed when next week starts",
      };
    }
    return giveBack ? { kind: "propose-give-back", member, amount, note, reason } : { kind: "propose-payment", member, amount, note, reason };
  };
  if (expense.kind === "give-back") return propose("A contribution given back is always voted on");
  if (expense.kind === "other") return propose("Only the agreed expense is paid back without a vote");
  const { symbol, decimals } = fundCurrency(fund);
  const left = fund.weeklyCap > fund.spentThisWeek ? fund.weeklyCap - fund.spentThisWeek : 0n;
  if (amount > left) {
    return propose(`It doesn't fit in what's left of this week's cap (${formatUnits(left, decimals)} ${symbol})`);
  }
  const { perReimbursement, perDay } = reimbursementLimits(fund);
  if (amount > perReimbursement) return propose("It's above the agent's per-reimbursement limit");
  if (today.reimbursed + amount > perDay) return propose("It's above the agent's daily reimbursement limit");
  if (amount > fund.currencyBalance) return { kind: "wait", reason: `The fund doesn't hold enough ${symbol} yet` };
  return { kind: "reimburse", member, amount, ref };
}
