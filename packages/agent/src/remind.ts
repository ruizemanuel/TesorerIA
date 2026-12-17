import { type Address, getAddress, isAddressEqual } from "viem";
import { USDT } from "./chain";
import type { FundEvent } from "./events";
import { type FundSnapshot, WEEK } from "./fund";

/** The founders, in week 0, are left out of the map. */
export function joinWeeks(events: readonly FundEvent[], weekOf: (event: FundEvent) => bigint): Map<Address, bigint> {
  const weeks = new Map<Address, bigint>();
  for (const event of events) {
    if (event.eventName === "MemberAdded") {
      weeks.set(getAddress(event.args.member), weekOf(event));
    } else if (event.eventName === "MemberReplaced") {
      weeks.set(getAddress(event.args.newMember), weeks.get(getAddress(event.args.oldMember)) ?? 0n);
    }
  }
  return weeks;
}

/** `ahead` is said whatever its size: whoever shows it decides from how much it's worth saying. */
export type MemberDues = { member: Address; owed: bigint; ahead: bigint };

/**
 * Less than this part of a weekly fee left to pay is no debt. Paying what Aportar asked must never turn into a debt
 * of a few pesos minutes later, when a conversion lost more than its margin, nor ask for a payment of a few centavos
 * of USDT that the agent wouldn't even convert.
 */
export const OWED_SAID_FROM_BPS = 50n;

const BPS = 10_000n;

/** `value` less the fee FundV2._creditShares sets aside from it. */
function lessFee(fund: FundSnapshot, value: bigint): bigint {
  return value - (value * BigInt(fund.feeBps)) / BPS;
}

/**
 * `joined` and `paid` are by checksummed account. Each week's fee falls due with the week: what a member didn't pay
 * isn't carried, and what they put in over it is, never below zero. What `paid` dates outside a member's weeks counts
 * in the nearest one: an event's week comes from its block's estimated time, and what went in must never be lost to it.
 */
export function memberDues({
  fund,
  weeklyFee,
  joined,
  paid,
}: {
  fund: FundSnapshot;
  weeklyFee: bigint;
  joined: ReadonlyMap<Address, bigint>;
  paid: ReadonlyMap<Address, ReadonlyMap<bigint, bigint>>;
}): MemberDues[] {
  const current = fund.week;
  return fund.members.map((member) => {
    const account = getAddress(member);
    const since = joined.get(account) ?? 0n;
    // A join week the clock put after the current one counts as the current one: what went in still has a week to count in.
    const first = since < current ? since : current;
    const inWeek = new Map<bigint, bigint>();
    for (const [week, amount] of paid.get(account) ?? []) {
      const counted = week < first ? first : week > current ? current : week;
      inWeek.set(counted, (inWeek.get(counted) ?? 0n) + amount);
    }
    let credit = 0n;
    for (let week = first; week < current; week++) {
      const left = credit + (inWeek.get(week) ?? 0n) - weeklyFee;
      credit = left > 0n ? left : 0n;
    }
    const covered = credit + (inWeek.get(current) ?? 0n);
    const short = covered >= weeklyFee ? 0n : covered <= 0n ? weeklyFee : weeklyFee - covered;
    return {
      member,
      owed: short * 10_000n < weeklyFee * OWED_SAID_FROM_BPS ? 0n : short,
      ahead: covered > weeklyFee ? covered - weeklyFee : 0n,
    };
  });
}

/**
 * The ProposalExecuted that follows the payment in its transaction: `execute` emits it last, so each payment of a batch
 * goes with its own.
 */
export function paidProposal(events: readonly FundEvent[], payment: FundEvent): bigint | undefined {
  const execution = events.find(
    (other) => other.eventName === "ProposalExecuted" && other.transactionHash === payment.transactionHash && other.logIndex > payment.logIndex,
  );
  return execution?.eventName === "ProposalExecuted" ? execution.args.id : undefined;
}

function positionOf(event: FundEvent): string {
  return `${event.transactionHash}:${event.logIndex}`;
}

/** In wARS, positive if the conversion brought less than its USDT had been credited. */
export type ConversionDifference = {
  difference: bigint;
  members: Address[];
  /** By checksummed account as it was at that conversion: the parts add up to `difference`. */
  shares: Map<Address, bigint>;
};

export type ConversionLoss = {
  /** By checksummed member: lost (positive) or gained (negative) against what it was credited. */
  byMember: Map<Address, bigint>;
  /** By the Conversion's `${transactionHash}:${logIndex}`, only when some of its USDT was credited to a current member. */
  byConversion: Map<string, ConversionDifference>;
};

/**
 * The contract credits a USDT contribution at the pool's TWAP and `convert` gets a little less or more: the member
 * whose USDT it was covers the difference. USDT is fungible, so conversions take the contributions in order of arrival
 * (the agent converts the whole balance at once, so this is what happened but for its caps).
 */
export function conversionLoss(events: readonly FundEvent[]): ConversionLoss {
  const queue: { member: Address | null; usdt: bigint; credited: bigint }[] = [];
  const byMember = new Map<Address, bigint>();
  const byConversion = new Map<string, ConversionDifference>();
  for (const event of events) {
    switch (event.eventName) {
      case "Contribution":
        if (isAddressEqual(event.args.token, USDT)) {
          queue.push({ member: getAddress(event.args.member), usdt: event.args.amount, credited: event.args.credited });
        }
        break;
      case "MemberReplaced": {
        const old = getAddress(event.args.oldMember);
        const next = getAddress(event.args.newMember);
        const loss = byMember.get(old);
        byMember.delete(old);
        if (loss !== undefined) byMember.set(next, loss);
        for (const tranche of queue) if (tranche.member === old) tranche.member = next;
        break;
      }
      case "MemberRemoved": {
        const gone = getAddress(event.args.member);
        const waiting = queue.reduce((sum, tranche) => sum + tranche.usdt, 0n);
        const returned = event.args.dollarReturned;
        if (returned >= waiting) {
          queue.length = 0;
        } else if (returned > 0n) {
          // Floored shares take out a little less than `returned`: the rest comes off the latest tranches, so what waits
          // is exactly what the fund still holds and no speck is left for a later conversion to take first.
          let out = 0n;
          for (const tranche of queue) {
            const usdt = (tranche.usdt * returned) / waiting;
            tranche.credited -= (tranche.credited * returned) / waiting;
            tranche.usdt -= usdt;
            out += usdt;
          }
          for (let i = queue.length - 1; i >= 0 && out < returned; i--) {
            const tranche = queue[i]!;
            const usdt = tranche.usdt < returned - out ? tranche.usdt : returned - out;
            tranche.credited -= (tranche.credited * usdt) / tranche.usdt;
            tranche.usdt -= usdt;
            out += usdt;
          }
          for (let i = queue.length - 1; i >= 0; i--) if (queue[i]!.usdt === 0n) queue.splice(i, 1);
        }
        for (const tranche of queue) if (tranche.member === gone) tranche.member = null;
        byMember.delete(gone);
        break;
      }
      case "Conversion": {
        // FundV2's names its member and credits what it got: nothing to charge. Only Fund's has a loss to work out.
        if ("member" in event.args) break;
        const { dollarIn, currencyOut } = event.args;
        let left = dollarIn;
        let difference = 0n;
        const members: Address[] = [];
        const shares = new Map<Address, bigint>();
        while (left > 0n && queue.length > 0) {
          const head = queue[0]!;
          const take = head.usdt < left ? head.usdt : left;
          const credited = (head.credited * take) / head.usdt;
          const worth = (currencyOut * take) / dollarIn;
          head.usdt -= take;
          head.credited -= credited;
          left -= take;
          if (head.usdt === 0n) queue.shift();
          if (head.member === null) continue;
          byMember.set(head.member, (byMember.get(head.member) ?? 0n) + credited - worth);
          shares.set(head.member, (shares.get(head.member) ?? 0n) + credited - worth);
          difference += credited - worth;
          if (!members.includes(head.member)) members.push(head.member);
        }
        if (members.length > 0) byConversion.set(positionOf(event), { difference, members, shares });
        break;
      }
    }
  }
  return { byMember, byConversion };
}

/**
 * By the Contribution's `${transactionHash}:${logIndex}`, with `events` from the fund's creation up to `fund`'s block.
 * Version 1 credits a dollar contribution as it arrives, so it has none to count. FundV2 keeps each member's dollars
 * pending until a conversion credits them, and the close gives them back with no event per member: they count nothing.
 */
export function dollarContributions(events: readonly FundEvent[], fund: FundSnapshot): Map<string, bigint> {
  const counted = new Map<string, bigint>();
  const dollar = fund.dollar;
  if (fund.version !== 2 || dollar === null) return counted;
  const queues = new Map<Address, { position: string; left: bigint }[]>();
  const add = (position: string, amount: bigint) => counted.set(position, (counted.get(position) ?? 0n) + amount);
  for (const event of events) {
    switch (event.eventName) {
      case "Contribution": {
        if (!isAddressEqual(event.args.token, dollar)) break;
        const member = getAddress(event.args.member);
        const position = positionOf(event);
        const queue = queues.get(member) ?? [];
        queue.push({ position, left: event.args.amount });
        queues.set(member, queue);
        counted.set(position, 0n);
        break;
      }
      case "Conversion": {
        // Only FundV2's names its member.
        if (!("member" in event.args)) break;
        const { dollarIn, credited } = event.args;
        const queue = queues.get(getAddress(event.args.member)) ?? [];
        let left = dollarIn;
        let given = 0n;
        while (left > 0n && queue.length > 0) {
          const head = queue[0]!;
          const take = head.left < left ? head.left : left;
          head.left -= take;
          left -= take;
          const part = left === 0n ? credited - given : (credited * take) / dollarIn;
          given += part;
          add(head.position, part);
          if (head.left === 0n) queue.shift();
        }
        break;
      }
      case "MemberReplaced": {
        const old = getAddress(event.args.oldMember);
        const queue = queues.get(old);
        queues.delete(old);
        if (queue !== undefined) queues.set(getAddress(event.args.newMember), queue);
        break;
      }
      case "MemberRemoved":
        queues.delete(getAddress(event.args.member));
        break;
      case "FundClosed":
        queues.clear();
        break;
    }
  }
  for (const [i, member] of fund.members.entries()) {
    const pending = fund.pendingDollar[i] ?? 0n;
    if (pending === 0n) continue;
    const value = fund.pendingValue[i] ?? 0n;
    for (const { position, left } of queues.get(getAddress(member)) ?? []) add(position, lessFee(fund, (value * left) / pending));
  }
  return counted;
}

/**
 * By checksummed account and by the contract's week: a week can come out negative, when more went out of it than came
 * in. A replacement moves the weeks to the new account, and a removal drops them, as the contract does with
 * contributions. `events` go from the fund's creation up to `fund`'s block.
 */
export function weeklyPaid({
  fund,
  events,
  weekOf,
  giveBacks = new Set(),
}: {
  fund: FundSnapshot;
  events: readonly FundEvent[];
  weekOf: (event: FundEvent) => bigint;
  giveBacks?: ReadonlySet<bigint>;
}): Map<Address, Map<bigint, bigint>> {
  const paid = new Map<Address, Map<bigint, bigint>>();
  const add = (member: Address, week: bigint, amount: bigint) => {
    const weeks = paid.get(member) ?? new Map<bigint, bigint>();
    weeks.set(week, (weeks.get(week) ?? 0n) + amount);
    paid.set(member, weeks);
  };
  const dollars = dollarContributions(events, fund);
  // Version 2 has no conversion loss to charge: its conversions credit what they got.
  const byConversion = fund.version === 1 ? conversionLoss(events).byConversion : new Map<string, ConversionDifference>();
  for (const event of events) {
    switch (event.eventName) {
      case "Contribution":
        add(getAddress(event.args.member), weekOf(event), event.args.credited + (dollars.get(positionOf(event)) ?? 0n));
        break;
      case "Payment": {
        // Only version 1 pays a give-back as a Payment: version 2 has its own event.
        if (fund.version !== 1) break;
        const id = paidProposal(events, event);
        if (id !== undefined && giveBacks.has(id)) add(getAddress(event.args.member), weekOf(event), -event.args.amount);
        break;
      }
      case "ContributionGivenBack":
        add(getAddress(event.args.member), weekOf(event), -event.args.amount);
        break;
      case "Conversion": {
        // FundV2's names its member and credits what it got: nothing to take off. Only Fund's has a difference to share out.
        if ("member" in event.args) break;
        const shares = byConversion.get(positionOf(event))?.shares;
        if (shares !== undefined) for (const [member, share] of shares) add(member, weekOf(event), -share);
        break;
      }
      case "MemberReplaced": {
        const old = getAddress(event.args.oldMember);
        const weeks = paid.get(old);
        paid.delete(old);
        if (weeks !== undefined) paid.set(getAddress(event.args.newMember), weeks);
        break;
      }
      case "MemberRemoved":
        paid.delete(getAddress(event.args.member));
        break;
    }
  }
  return paid;
}

export type CloseShare = { member: Address; contributed: bigint; currency: bigint; dollar: bigint };

/**
 * Split like `Fund._split` does. This is version 1's rule: FundV2 gives each member their own pending dollars back
 * first, and splits only the rest.
 */
export function closeShares(fund: FundSnapshot): { shares: CloseShare[]; spread: bigint } {
  const n = BigInt(fund.members.length);
  const total = fund.totalContributed;
  const shares = fund.members.map((member, i) => {
    const contributed = fund.contributed[i] ?? 0n;
    return {
      member,
      contributed,
      currency: total === 0n ? fund.currencyBalance / n : (fund.currencyBalance * contributed) / total,
      dollar: total === 0n ? fund.dollarBalance / n : (fund.dollarBalance * contributed) / total,
    };
  });
  const amounts = shares.map((s) => s.contributed);
  const max = amounts.reduce((a, b) => (b > a ? b : a), 0n);
  const min = amounts.reduce((a, b) => (b < a ? b : a), max);
  return { shares, spread: max - min };
}

/** Addresses and amounts only, never names or sentences: the web writes the text in the page's language. */
export type WeekSummaryFacts = {
  week: bigint;
  block: bigint;
  startsAt: bigint;
  endsAt: bigint;
  /** The fund's whole balance at `block`, as Inicio counts it: balanceInWars in version 1, balanceInCurrency in 2. */
  balance: bigint;
  dues: { member: Address; owed: bigint }[];
  /**
   * True when `dues` is what each one didn't pay of this week's fee. False in the photos kept before 14/12/2026, where
   * `dues` is each one's whole debt, accumulated week after week: they stay as they were.
   */
  duesOfTheWeek: boolean;
  contributed: bigint;
  reimbursements: { member: Address; amount: bigint }[];
  payments: { member: Address; amount: bigint; note: string; givenBack: boolean }[];
  joined: Address[];
};

/**
 * `fund` is read at the week's last block, `weekOf` is the screen's, and `events` go from the fund's creation up to
 * that block: the dues need everything each member put in, week by week, and a payment's note is in its proposal,
 * which may be older than the week. Only the events from `first` on are the week's.
 */
export function weekSummary({
  fund,
  balance,
  weeklyFee,
  events,
  first,
  weekOf,
  giveBacks = new Set(),
}: {
  fund: FundSnapshot;
  balance: bigint;
  weeklyFee: bigint;
  events: readonly FundEvent[];
  first: bigint;
  weekOf: (event: FundEvent) => bigint;
  giveBacks?: ReadonlySet<bigint>;
}): WeekSummaryFacts {
  const dues = memberDues({
    fund,
    weeklyFee,
    joined: joinWeeks(events, weekOf),
    paid: weeklyPaid({ fund, events, weekOf, giveBacks }),
  }).map(({ member, owed }) => ({
    member,
    owed,
  }));
  const notes = new Map<bigint, string>();
  for (const event of events) if (event.eventName === "ProposalCreated") notes.set(event.args.id, event.args.note);
  const week = events.filter((event) => event.blockNumber >= first && event.blockNumber <= fund.block);
  const noteOf = (id: bigint | undefined) => (id === undefined ? "" : (notes.get(id) ?? ""));
  // Empty in version 1, whose dollar contributions are credited as they arrive.
  const dollars = dollarContributions(events, fund);
  let contributed = 0n;
  const reimbursements: WeekSummaryFacts["reimbursements"] = [];
  const payments: WeekSummaryFacts["payments"] = [];
  const joined: Address[] = [];
  for (const event of week) {
    switch (event.eventName) {
      case "Contribution":
        contributed += event.args.credited + (dollars.get(positionOf(event)) ?? 0n);
        break;
      case "Reimbursement":
        reimbursements.push({ member: getAddress(event.args.member), amount: event.args.amount });
        break;
      case "Payment": {
        const id = paidProposal(week, event);
        payments.push({
          member: getAddress(event.args.member),
          amount: event.args.amount,
          note: noteOf(id),
          givenBack: id !== undefined && giveBacks.has(id),
        });
        break;
      }
      case "ContributionGivenBack":
        payments.push({ member: getAddress(event.args.member), amount: event.args.amount, note: noteOf(paidProposal(week, event)), givenBack: true });
        break;
      case "MemberAdded":
        joined.push(getAddress(event.args.member));
        break;
    }
  }
  return {
    week: fund.week,
    block: fund.block,
    startsAt: fund.startTime + fund.week * WEEK,
    endsAt: fund.startTime + (fund.week + 1n) * WEEK,
    balance,
    dues,
    duesOfTheWeek: true,
    contributed,
    reimbursements,
    payments,
    joined,
  };
}
