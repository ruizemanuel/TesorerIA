import { type FundSnapshot, type FundVersion, memberDues } from "@tesoreria/agent";
import { type Address, getAddress } from "viem";
import type { Messages } from "./i18n/messages";

export type MemberRow = {
  /** 1-based, in the contract's order: the founders as they joined, then whoever was added. */
  position: number;
  member: Address;
  name: string;
  isMe: boolean;
  owed: bigint;
};

export type FundView = {
  address: Address;
  name: string;
  agreedExpense: string;
  closed: boolean;
  balance: bigint;
  version: FundVersion;
  currency: Address;
  dollar: Address | null;
  feeBps: number;
  balanceCap: bigint;
  /**
   * What the contract counts toward `balanceCap`: version 1's whole balance; version 2's available currency and every
   * member's pending dollars, without the dollars sent to it directly, which are nobody's. Never less than the
   * contract's count.
   */
  counted: bigint;
  weeklyFee: bigint;
  weeklyCap: bigint;
  spentThisWeek: bigint;
  leftThisWeek: bigint;
  votesRequired: number;
  week: bigint;
  rows: MemberRow[];
  me: { owed: bigint; ahead: bigint; share: bigint } | null;
};

export function countPaid(rows: readonly MemberRow[]): number {
  return rows.filter((row) => row.owed === 0n).length;
}

export function lastPaidWeek(paid: ReadonlyMap<Address, ReadonlyMap<bigint, bigint>>): bigint | null {
  let last: bigint | null = null;
  for (const byWeek of paid.values()) {
    for (const [week, amount] of byWeek) if (amount > 0n && (last === null || week > last)) last = week;
  }
  return last;
}

/**
 * Paid ahead under this part of a weekly fee (1 %) isn't said: it's what's left of the margin Aportar adds to USDT
 * (USDT_MARGIN_BPS, 0,3 %) after its conversion, and its cents, not money put in ahead.
 */
const AHEAD_SAID_FROM_BPS = 100n;

export function buildFundView({
  snapshot,
  name,
  agreedExpense,
  balance,
  weeklyFee,
  joined,
  paid,
  names,
  viewer,
  m,
}: {
  snapshot: FundSnapshot;
  name: string;
  agreedExpense: string;
  balance: bigint;
  weeklyFee: bigint;
  joined: ReadonlyMap<Address, bigint>;
  /**
   * By checksummed account, week by week: net of what was given back and, in version 1, of what converting their USDT
   * lost.
   */
  paid: ReadonlyMap<Address, ReadonlyMap<bigint, bigint>>;
  /** By checksummed account. */
  names: ReadonlyMap<Address, string>;
  viewer: Address | null;
  m: Messages;
}): FundView {
  const me = viewer === null ? null : getAddress(viewer);
  const dues = memberDues({ fund: snapshot, weeklyFee, joined, paid });
  const rows = dues.map(({ member, owed }, i) => {
    const address = getAddress(member);
    return { position: i + 1, member: address, name: names.get(address) ?? m.common.member(i + 1), isMe: address === me, owed };
  });
  const mine = rows.find((row) => row.isMe);
  // Only version 2 holds a member's dollars apart until they're converted.
  const pending = snapshot.version === 2 ? snapshot.pendingValue.reduce((sum, value) => sum + value, 0n) : 0n;
  // What flooring each member's value apart can leave out of the contract's count (`counted`): a wei for each but one.
  const pendingMembers = snapshot.version === 2 ? snapshot.pendingDollar.filter((dollars) => dollars > 0n).length : 0;
  const flooredApart = BigInt(Math.max(0, pendingMembers - 1));
  let share = 0n;
  let ahead = 0n;
  if (mine !== undefined) {
    const over = dues[mine.position - 1]!.ahead;
    ahead = over * 10_000n >= weeklyFee * AHEAD_SAID_FROM_BPS ? over : 0n;
    // Fund._split pays each token in proportion to what each contributed (equal parts if no one did), by the contract's
    // count, with what was given back still in it in version 1. FundV2._split first gives each member their own pending
    // dollars back, whole, and splits the rest that way.
    const i = mine.position - 1;
    const counted = snapshot.contributed[i] ?? 0n;
    const rest = balance > pending ? balance - pending : 0n;
    const own = snapshot.version === 2 ? (snapshot.pendingValue[i] ?? 0n) : 0n;
    share =
      (snapshot.totalContributed === 0n ? rest / BigInt(snapshot.members.length) : (rest * counted) / snapshot.totalContributed) + own;
  }
  return {
    address: snapshot.address,
    name,
    agreedExpense,
    closed: snapshot.closed,
    balance,
    version: snapshot.version,
    currency: snapshot.currency,
    dollar: snapshot.dollar,
    feeBps: snapshot.feeBps,
    balanceCap: snapshot.balanceCap,
    counted: snapshot.version === 2 ? snapshot.currencyBalance + pending + flooredApart : balance,
    weeklyFee,
    weeklyCap: snapshot.weeklyCap,
    spentThisWeek: snapshot.spentThisWeek,
    leftThisWeek: snapshot.weeklyCap > snapshot.spentThisWeek ? snapshot.weeklyCap - snapshot.spentThisWeek : 0n,
    votesRequired: snapshot.votesRequired,
    week: snapshot.week,
    rows,
    me: mine === undefined ? null : { owed: mine.owed, ahead, share },
  };
}
