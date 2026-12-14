import { type Address, getAddress, isAddressEqual } from "viem";
import { USDT } from "./chain";
import type { FundEvent } from "./events";
import { type FundSnapshot, WEEK } from "./fund";

/**
 * The week each member joined, from the fund's events: the founders in week 0 (left out of the map), an
 * added member in the week of its MemberAdded, and a replacement address in its predecessor's week.
 * `weekOf` gives the fund week an event happened in.
 */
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

/**
 * What a member should have put in by the end of this week, what they did, and what they owe, in the fund's currency. What
 * they did is, in version 1, what they contributed less what was given back to them and what converting their USDT lost;
 * in version 2, what they contributed and their pending dollars net of the fee (memberDues).
 */
export type MemberDues = { member: Address; due: bigint; contributed: bigint; owed: bigint };

/**
 * Less than this part of a weekly fee left to pay (0,5 %: $ 50 of $ 10.000) is no debt yet: it goes with the next
 * week's, since the dues add up every week's fee. Paying what Aportar asked must never turn into a debt of a few pesos
 * minutes later, when a conversion lost more than its margin, nor ask for a payment of a few centavos of USDT that
 * the agent wouldn't even convert (conversion-loss design).
 */
export const OWED_SAID_FROM_BPS = 50n;

const BPS = 10_000n;

/** What converting `value` of the currency credits a member: `value` less the fee FundV2._creditShares sets aside from it. */
function lessFee(fund: FundSnapshot, value: bigint): bigint {
  return value - (value * BigInt(fund.feeBps)) / BPS;
}

/**
 * Each member's dues at `weeklyFee` per week, from the week they joined through the current one (spec, 8.1:
 * reminders). `weeklyFee` is the fund's fee, which lives off chain. Under OWED_SAID_FROM_BPS of the fee owed is nothing.
 *
 * In version 1, what a member was given back of their contributions (`givenBack`) and what converting their USDT lost
 * (`conversionLoss`, negative when it gained), both by checksummed account, don't count as put in. Version 2 ignores
 * both: its contract takes a give-back off what the member contributed, and a conversion credits what it got. What its
 * members put in is what they contributed plus their pending dollars at their TWAP value, less the fee converting them
 * will set aside: whoever sent USDT a minute ago doesn't owe, even with the agent stopped.
 */
export function memberDues({
  fund,
  weeklyFee,
  joined,
  givenBack = new Map(),
  conversionLoss = new Map(),
}: {
  fund: FundSnapshot;
  weeklyFee: bigint;
  joined: ReadonlyMap<Address, bigint>;
  givenBack?: ReadonlyMap<Address, bigint>;
  conversionLoss?: ReadonlyMap<Address, bigint>;
}): MemberDues[] {
  return fund.members.map((member, i) => {
    const weeks = fund.week - (joined.get(getAddress(member)) ?? 0n) + 1n;
    const due = weeks > 0n ? weeklyFee * weeks : 0n;
    const gross = fund.contributed[i] ?? 0n;
    const net =
      fund.version === 2
        ? gross + lessFee(fund, fund.pendingValue[i] ?? 0n)
        : gross - (givenBack.get(getAddress(member)) ?? 0n) - (conversionLoss.get(getAddress(member)) ?? 0n);
    const contributed = net > 0n ? net : 0n;
    const short = due > contributed ? due - contributed : 0n;
    return { member, due, contributed, owed: short * 10_000n < weeklyFee * OWED_SAID_FROM_BPS ? 0n : short };
  });
}

/**
 * The proposal a Payment (or a version 2 ContributionGivenBack) in `events` paid: the ProposalExecuted that follows it in
 * the same transaction (`execute` emits it last), so each payment of a batch goes with its own.
 */
export function paidProposal(events: readonly FundEvent[], payment: FundEvent): bigint | undefined {
  const execution = events.find(
    (other) => other.eventName === "ProposalExecuted" && other.transactionHash === payment.transactionHash && other.logIndex > payment.logIndex,
  );
  return execution?.eventName === "ProposalExecuted" ? execution.args.id : undefined;
}

/**
 * What each member was given back of their contributions (spec, 7.3): the Payments of the proposals in `giveBacks`
 * (by id) that `events` executed. The contract can't lower what a member contributed, so the dues take it off. It
 * moves with a member who is replaced and goes with one who is removed, as the contract does with contributions.
 */
export function givenBack(events: readonly FundEvent[], giveBacks: ReadonlySet<bigint>): Map<Address, bigint> {
  const back = new Map<Address, bigint>();
  for (const event of events) {
    if (event.eventName === "Payment") {
      const id = paidProposal(events, event);
      if (id === undefined || !giveBacks.has(id)) continue;
      const member = getAddress(event.args.member);
      back.set(member, (back.get(member) ?? 0n) + event.args.amount);
    } else if (event.eventName === "MemberReplaced") {
      const old = getAddress(event.args.oldMember);
      const amount = back.get(old);
      back.delete(old);
      if (amount !== undefined) back.set(getAddress(event.args.newMember), amount);
    } else if (event.eventName === "MemberRemoved") {
      back.delete(getAddress(event.args.member));
    }
  }
  return back;
}

/** Where an event is in the chain, `${transactionHash}:${logIndex}`: what tells one event from every other. */
function positionOf(event: FundEvent): string {
  return `${event.transactionHash}:${event.logIndex}`;
}

/** A conversion's USDT against what it had been credited, in wARS: positive if it brought less, and whose it was. */
export type ConversionDifference = {
  difference: bigint;
  members: Address[];
  /**
   * What fell to each member of `difference`, by checksummed account as it was at that conversion (negative if their USDT
   * gained): the parts add up to `difference`.
   */
  shares: Map<Address, bigint>;
};

export type ConversionLoss = {
  /** By checksummed member: what converting their USDT lost (positive) or gained (negative) against what it was credited. */
  byMember: Map<Address, bigint>;
  /** By the Conversion's `${transactionHash}:${logIndex}`, only when some of its USDT was credited to a current member. */
  byConversion: Map<string, ConversionDifference>;
};

/**
 * What converting each member's USDT got against what it was credited at (conversion-loss design). The contract credits
 * a USDT contribution at the pool's TWAP, and `convert` gets a little less (or more): the dues count what it got, so the
 * member whose USDT it was covers the difference and the fund holds what it says was put in.
 *
 * USDT is fungible, so conversions take the USDT contributions in order of arrival (the agent converts the whole balance
 * at once, so this is what happened but for its caps). Every USDT of a conversion is worth the same, `currencyOut / dollarIn`,
 * whatever it was credited at. USDT that came in without `contributeUsdt` has no one to charge. A replaced member's loss
 * and USDT still waiting move to the new account; a member who leaves takes their loss with them, `dollarReturned` comes
 * out of the USDT waiting in proportion, without charging anyone, and what they left waiting is no one's.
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
 * What each dollar contribution of a version 2 fund counts, in its currency, by the Contribution's position
 * (`${transactionHash}:${logIndex}`): the weeks' summaries count it in the week it arrived (weekSummary). `events` go from
 * the fund's creation up to `fund`'s block.
 *
 * FundV2 keeps each member's dollars pending under their name until a conversion credits them, so every member has their
 * own queue of dollar contributions, oldest first, and the count is exact:
 * - a Conversion takes its `dollarIn` from its member's queue and gives each contribution it took its part of `credited`,
 *   in proportion (the last one gets what rounding leaves, so the parts add up to `credited`);
 * - a replacement moves the queue to the new account, as the contract moves the pending dollars;
 * - a removal empties the queue, and so does the close for everyone (`_split` gives the pending dollars back with no
 *   event per member): what they gave back counts nothing;
 * - what is still pending at `fund`'s block counts its part of the member's `pendingValue`, less the fee converting it
 *   will set aside; nothing if the contract says the member has nothing pending.
 * Version 1 credits a dollar contribution as it arrives, so it has none to count here.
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
 * What each member put in, week by week (weekly-dues design): by checksummed account and by the contract's week (`weekOf`
 * gives the week an event happened in), the change in what they put in, in the fund's currency. A week can come out
 * negative, when more went out of it than came in. It is what memberDues spreads over the weeks, rule by rule:
 * - a Contribution counts what it credited and, in version 2, what its dollars count on top (dollarContributions: what
 *   their conversion credited or, still pending, their TWAP value net of the fee), in the week it was sent;
 * - in version 1, a Payment of a proposal in `giveBacks` takes its amount off the week it was paid, and a Conversion takes
 *   off each member's part of its difference (conversionLoss), or adds it when it gained, in the week it converted;
 * - in version 2, a ContributionGivenBack takes its amount off the week it was given back (version 2's conversions credit
 *   what they got: they have nothing to take off);
 * - a replacement moves the weeks to the new account, and a removal drops them, as the contract does with contributions.
 * `events` go from the fund's creation up to `fund`'s block.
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
  const { byConversion } = conversionLoss(events);
  for (const event of events) {
    switch (event.eventName) {
      case "Contribution":
        add(getAddress(event.args.member), weekOf(event), event.args.credited + (dollars.get(positionOf(event)) ?? 0n));
        break;
      case "Payment": {
        // Only version 1 pays a give-back as a Payment: version 2 has its own event.
        const id = paidProposal(events, event);
        if (fund.version === 1 && id !== undefined && giveBacks.has(id)) add(getAddress(event.args.member), weekOf(event), -event.args.amount);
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

/** A member's part if the fund closed now. */
export type CloseShare = { member: Address; contributed: bigint; currency: bigint; dollar: bigint };

/**
 * What each member would get if a version 1 fund closed now, split like `Fund._split` does: in proportion to what
 * each contributed, or equally if no one did. `spread` is the gap between the largest and smallest
 * contribution, which the agent points out when someone proposes to close (spec, 7.3). This is version 1's rule:
 * FundV2 gives each member their own pending dollars back first, and splits only the rest.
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

/**
 * What the agent keeps of a week once it closed (spec, 9.4): read at the week's last block, so it stays the photo
 * of the close. Addresses and amounts only, never names or sentences: the web writes the text in the page's language.
 */
export type WeekSummaryFacts = {
  /** The contract's week, from 0. */
  week: bigint;
  /** The week's last block, which the snapshot and the balance were read at. */
  block: bigint;
  /** Seconds: startTime + week × WEEK, and the start of the next week. */
  startsAt: bigint;
  endsAt: bigint;
  /** The fund's whole balance at `block`, the same count as the inicio: balanceInWars in version 1, balanceInCurrency in 2. */
  balance: bigint;
  /** Every member at `block`, in the contract's order, with what they owed when the week closed (memberDues). */
  dues: { member: Address; owed: bigint }[];
  /**
   * What the week's contributions put in, added up: each one's Contribution.credited, and in version 2 what each dollar
   * contribution counts on top (dollarContributions).
   */
  contributed: bigint;
  reimbursements: { member: Address; amount: bigint }[];
  /** Each payment the group approved, with its proposal's note, and whether it gave a contribution back (spec, 7.3). */
  payments: { member: Address; amount: bigint; note: string; givenBack: boolean }[];
  /** Who joined in the week (MemberAdded). */
  joined: Address[];
};

/**
 * The photo of the week `fund` was read in, at its last block (spec, 9.4). `events` go from the fund's creation up to
 * that block: the dues need every MemberAdded (joinWeeks, with the screen's `weekOf`), and a payment's note is in its
 * proposal, which may be older than the week. Only the events from `first` on are the week's. The summary doesn't list
 * conversions. In version 1 they only count in the dues, through what they got under or over what their USDT was
 * credited (conversionLoss), and `giveBacks` are the proposals (by id) whose payment gave a contribution back. In
 * version 2 a dollar contribution counts in the week it arrived, at what its conversion credited or, still pending, at
 * its TWAP value net of the fee (dollarContributions); and a contribution given back is one of the week's payments.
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
    // Version 2 needs neither: its contract already counts both in what each member contributed.
    ...(fund.version === 1 ? { givenBack: givenBack(events, giveBacks), conversionLoss: conversionLoss(events).byMember } : {}),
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
    contributed,
    reimbursements,
    payments,
    joined,
  };
}
