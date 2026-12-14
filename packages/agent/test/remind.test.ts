import { type Address, type Hash, getAddress, pad, toHex } from "viem";
import { describe, expect, it } from "vitest";
import { USDT, WARS } from "../src/chain";
import type { FundEvent } from "../src/events";
import { closeShares, conversionLoss, dollarContributions, joinWeeks, memberDues, weekSummary, weeklyPaid } from "../src/remind";
import {
  BLOCK,
  MEMBERS,
  OUTSIDER,
  USDT_UNIT,
  WARS_UNIT,
  converted,
  fundSnapshot,
  fundSnapshotV2,
  fundSnapshotWithPending,
  memberAdded,
  memberReplaced,
  reimbursed,
  ref,
} from "./support/fixtures";

const [ANA, BETO, CARLA] = MEMBERS as [Address, Address, Address];
const FEE = 10_000n * WARS_UNIT;

/** A version 2 fund's events, at `block` in transaction `tx`: what FundV2 emits. */
const v2At = (block: bigint, tx: number, logIndex = 0) => ({ blockNumber: block, transactionHash: pad(toHex(tx), { size: 32 }) as Hash, logIndex });
/** contributeDollar: the dollars wait under the member's name, credited with nothing until they're converted. */
const dollarIn = (member: Address, amount: bigint, block: bigint, tx: number): FundEvent => ({
  eventName: "Contribution",
  args: { member, token: USDT, amount, credited: 0n },
  ...v2At(block, tx),
});
/** convert: one member's part of a swap, and what it credited them once the fee was set aside. */
const convertedFor = (member: Address, dollarAmount: bigint, currencyOut: bigint, credited: bigint, block: bigint, tx: number, logIndex = 0): FundEvent => ({
  eventName: "Conversion",
  args: { member, dollarIn: dollarAmount, currencyOut, credited },
  ...v2At(block, tx, logIndex),
});
const positionOf = (event: FundEvent) => `${event.transactionHash}:${event.logIndex}`;

describe("joinWeeks", () => {
  it("dates an added member by its event, and a replacement by its predecessor", () => {
    const weekOfBlock = new Map([
      [100n, 1n],
      [200n, 3n],
    ]);
    const events = [memberAdded(OUTSIDER, 100n), memberReplaced(OUTSIDER, CARLA, 200n), memberReplaced(ANA, BETO, 200n)];
    const weeks = joinWeeks(events, (event: FundEvent) => weekOfBlock.get(event.blockNumber) ?? 0n);
    expect(weeks).toEqual(
      new Map([
        [OUTSIDER, 1n],
        [CARLA, 1n],
        [BETO, 0n],
      ]),
    );
  });
});

describe("memberDues: the fee falls due with the week (weekly-dues design)", () => {
  /** What one member put in, week by week, as weeklyPaid gives it: [week, amount] each. */
  const weeks = (...entries: [bigint, bigint][]) => new Map(entries);
  const dues = (week: bigint, paid: ReadonlyMap<Address, ReadonlyMap<bigint, bigint>>, joined: ReadonlyMap<Address, bigint> = new Map()) =>
    memberDues({ fund: fundSnapshot({ week }), weeklyFee: FEE, joined, paid });

  it("owes one fee this week, however many weeks nobody paid", () => {
    expect(dues(3n, new Map())).toEqual([
      { member: ANA, owed: FEE, ahead: 0n },
      { member: BETO, owed: FEE, ahead: 0n },
      { member: CARLA, owed: FEE, ahead: 0n },
    ]);
  });

  it("starts a new week at zero for whoever didn't pay the last one", () => {
    // Beto paid weeks 0, 1 and 3, and not week 2: what he didn't pay of week 2 went with it.
    const paid = new Map([[BETO, weeks([0n, FEE], [1n, FEE], [3n, FEE])]]);
    expect(dues(3n, paid)[1]).toEqual({ member: BETO, owed: 0n, ahead: 0n });
  });

  it("carries what was put in over the fee as paid ahead, and uses it up", () => {
    // Ana put in two fees in week 2: one is week 2's, the other week 3's.
    const paid = new Map([[ANA, weeks([2n, 2n * FEE])]]);
    expect(dues(2n, paid)[0]).toEqual({ member: ANA, owed: 0n, ahead: FEE });
    expect(dues(3n, paid)[0]).toEqual({ member: ANA, owed: 0n, ahead: 0n });
    expect(dues(4n, paid)[0]).toEqual({ member: ANA, owed: FEE, ahead: 0n });
  });

  it("never owes more than one fee, and a week below zero leaves no debt", () => {
    // A give-back, or in version 1 a conversion that lost, in a week nothing went in.
    expect(dues(2n, new Map([[ANA, weeks([2n, -5n * FEE])]]))[0]).toEqual({ member: ANA, owed: FEE, ahead: 0n });
    expect(dues(2n, new Map([[ANA, weeks([1n, -5n * FEE], [2n, FEE])]]))[0]).toEqual({ member: ANA, owed: 0n, ahead: 0n });
  });

  it("owes nothing under 0,5 % of the weekly fee", () => {
    // The real fund, 12/10: 5 USDT credited as 8,034.2278… wARS, then the $ 1.965,77 the screen showed.
    const credited = 8_034_227_833_761_027_780_166n;
    const shown = 1_965_770_000_000_000_000_000n;
    const owed = (put: bigint) => dues(0n, new Map([[ANA, weeks([0n, put])]]))[0]?.owed;
    expect(owed(credited + shown)).toBe(0n);
    expect(owed(FEE - (4_999n * WARS_UNIT) / 100n)).toBe(0n); // $ 49,99
    expect(owed(FEE - 50n * WARS_UNIT)).toBe(50n * WARS_UNIT);
  });

  it("counts what went in before the week a member joined in that week, and after the current week in the current one", () => {
    // A block's time is estimated (the e2e's fork jumps its clock), so an event can be dated a week off: what went in is
    // never lost. Carla joined in week 2 with a fee dated week 1, and Ana's fee is dated week 3 while the fund reads week 2.
    expect(dues(2n, new Map([[CARLA, weeks([1n, FEE])]]), new Map([[CARLA, 2n]]))[2]).toEqual({ member: CARLA, owed: 0n, ahead: 0n });
    expect(dues(2n, new Map([[ANA, weeks([3n, FEE])]]))[0]).toEqual({ member: ANA, owed: 0n, ahead: 0n });
  });
});

describe("dollarContributions: what each dollar contribution of a version 2 fund counts", () => {
  const W = WARS_UNIT;
  const U = USDT_UNIT;

  it("takes a member's dollars first in, first out, and values what's still pending by its part of the TWAP value, net of the fee", () => {
    const first = dollarIn(ANA, 3n * U, BLOCK - 100n, 30);
    const second = dollarIn(ANA, 3n * U, BLOCK - 90n, 31);
    const beto = dollarIn(BETO, 6n * U, BLOCK - 80n, 32);
    const carla = dollarIn(CARLA, 6n * U, BLOCK - 75n, 33);
    const events = [
      first,
      second,
      beto,
      carla,
      // 2 of Ana's USDT gave 3.330, credited at 3.321,675: all from her first 3.
      convertedFor(ANA, 2n * U, 3_330n * W, 3_321_675n * (W / 1_000n), BLOCK - 70n, 34),
      memberReplaced(BETO, OUTSIDER, BLOCK - 60n, 35),
    ];
    // Ana's 4 USDT left are worth 6.680 at the TWAP, and the 6 Beto left to his new account 10.020. The contract says
    // Carla has nothing pending (a history read short of a conversion): hers is worth nothing, and nothing is divided by 0.
    const fund = fundSnapshotV2({
      members: [ANA, OUTSIDER, CARLA],
      pendingDollar: [4n * U, 6n * U, 0n],
      pendingValue: [6_680n * W, 10_020n * W, 0n],
      totalPendingDollar: 10n * U,
      dollarBalance: 10n * U,
    });
    const counted = dollarContributions(events, fund);
    // 3.321,675 converted, and a quarter of 6.680 less 0,25 %: 1.665,825.
    expect(counted.get(positionOf(first))).toBe(4_987_500n * (W / 1_000n));
    expect(counted.get(positionOf(second))).toBe(4_997_475n * (W / 1_000n));
    expect(counted.get(positionOf(beto))).toBe(9_994_950n * (W / 1_000n));
    expect(counted.get(positionOf(carla))).toBe(0n);
    expect(counted.size).toBe(4);
  });

  it("splits a conversion's credit among the contributions it took, adding up to exactly what it credited", () => {
    const contributions = [dollarIn(ANA, 1n * U, BLOCK - 100n, 30), dollarIn(ANA, 1n * U, BLOCK - 90n, 31), dollarIn(ANA, 1n * U, BLOCK - 80n, 32)];
    // A credit 3 doesn't divide: the thirds, rounded down, would leave a wei out.
    const counted = dollarContributions([...contributions, convertedFor(ANA, 3n * U, 4_995n * W, 4_982_512_500_000_000_000_001n, BLOCK - 70n, 33)], fundSnapshotV2());
    expect([...counted.values()].reduce((sum, value) => sum + value, 0n)).toBe(4_982_512_500_000_000_000_001n);
  });

  it("counts nothing for the dollars the close gave back, and nothing at all in version 1", () => {
    const pending = dollarIn(ANA, 6n * U, BLOCK - 100n, 30);
    const closed: FundEvent = { eventName: "FundClosed", args: { currencyBalance: 90_000n * W, dollarBalance: 6n * U }, ...v2At(BLOCK - 50n, 31) };
    expect(dollarContributions([pending, closed], fundSnapshotV2({ closed: true }))).toEqual(new Map([[positionOf(pending), 0n]]));
    expect(dollarContributions([pending], fundSnapshot({ pendingDollar: [6n * U, 0n, 0n], pendingValue: [10_020n * W, 0n, 0n] }))).toEqual(new Map());
  });
});

describe("conversionLoss (conversion-loss design)", () => {
  const W = WARS_UNIT;
  const U = USDT_UNIT;
  const DIEGO = getAddress("0x000000000000000000000000000000000000d1e6");
  const at = (block: bigint, tx: number) => ({ blockNumber: block, transactionHash: pad(toHex(tx), { size: 32 }) as Hash, logIndex: 0 });
  const paidUsdt = (member: Address, usdt: bigint, credited: bigint, block: bigint, tx: number): FundEvent => ({
    eventName: "Contribution",
    args: { member, token: USDT, amount: usdt, credited: credited },
    ...at(block, tx),
  });
  const conversion = (dollarIn: bigint, currencyOut: bigint, block: bigint, tx: number): FundEvent => ({ eventName: "Conversion", args: { dollarIn, currencyOut }, ...at(block, tx) });
  const key = (event: FundEvent) => `${event.transactionHash}:${event.logIndex}`;

  it("charges a member what their USDT brought under what it was credited", () => {
    const conv = conversion(6n * U, 9_997n * W, BLOCK - 90n, 31);
    const loss = conversionLoss([paidUsdt(ANA, 6n * U, 10_000n * W, BLOCK - 100n, 30), conv]);
    expect(loss.byMember).toEqual(new Map([[ANA, 3n * W]]));
    expect(loss.byConversion.get(key(conv))).toEqual({ difference: 3n * W, members: [ANA], shares: new Map([[ANA, 3n * W]]) });
  });

  it("says each member's part of a conversion's difference", () => {
    // 12 USDT brought 19.950, 9.975 for each 6: Ana's were credited at 10.000, so she covers 25; Carla's at 9.900, so a gain
    // of 75 is hers, a negative part.
    const conv = conversion(12n * U, 19_950n * W, BLOCK - 90n, 32);
    const { byConversion } = conversionLoss([paidUsdt(ANA, 6n * U, 10_000n * W, BLOCK - 100n, 30), paidUsdt(CARLA, 6n * U, 9_900n * W, BLOCK - 95n, 31), conv]);
    const found = byConversion.get(key(conv));
    expect(found?.shares).toEqual(
      new Map([
        [ANA, 25n * W],
        [CARLA, -75n * W],
      ]),
    );
    expect(found?.difference).toBe(-50n * W);
    expect([...(found?.shares.values() ?? [])].reduce((sum, part) => sum + part, 0n)).toBe(found?.difference);
  });

  it("values each USDT of a batch at the same price, whatever it was credited at", () => {
    const conv = conversion(12n * U, 20_000n * W, BLOCK - 90n, 32);
    const loss = conversionLoss([paidUsdt(ANA, 6n * U, 10_000n * W, BLOCK - 100n, 30), paidUsdt(BETO, 6n * U, 10_060n * W, BLOCK - 95n, 31), conv]);
    expect(loss.byMember).toEqual(
      new Map([
        [ANA, 0n],
        [BETO, 60n * W],
      ]),
    );
    expect(loss.byConversion.get(key(conv))).toEqual({
      difference: 60n * W,
      members: [ANA, BETO],
      shares: new Map([
        [ANA, 0n],
        [BETO, 60n * W],
      ]),
    });
  });

  it("follows a contribution converted in two parts, and gives back a gain", () => {
    const first = conversion(4n * U, 6_380n * W, BLOCK - 90n, 31);
    const second = conversion(6n * U, 9_630n * W, BLOCK - 80n, 32);
    const loss = conversionLoss([paidUsdt(ANA, 10n * U, 16_000n * W, BLOCK - 100n, 30), first, second]);
    expect(loss.byMember).toEqual(new Map([[ANA, -10n * W]]));
    expect(loss.byConversion.get(key(first))?.difference).toBe(20n * W);
    expect(loss.byConversion.get(key(second))?.difference).toBe(-30n * W);
  });

  it("gives nobody the USDT that came in without contributeUsdt", () => {
    const conv = conversion(9n * U, 14_400n * W, BLOCK - 90n, 31);
    const loss = conversionLoss([paidUsdt(ANA, 6n * U, 10_000n * W, BLOCK - 100n, 30), conv]);
    expect(loss.byMember).toEqual(new Map([[ANA, 400n * W]]));
    expect(loss.byConversion.get(key(conv))).toEqual({ difference: 400n * W, members: [ANA], shares: new Map([[ANA, 400n * W]]) });
  });

  it("leaves out wARS contributions and USDT not converted yet", () => {
    const inWars: FundEvent = { eventName: "Contribution", args: { member: ANA, token: WARS, amount: 10_000n * W, credited: 10_000n * W }, ...at(BLOCK - 100n, 30) };
    const loss = conversionLoss([inWars, paidUsdt(BETO, 6n * U, 10_000n * W, BLOCK - 95n, 31)]);
    expect(loss.byMember).toEqual(new Map());
    expect(loss.byConversion).toEqual(new Map());
  });

  it("moves a member's loss and their USDT waiting to their new account", () => {
    const later = conversion(6n * U, 9_990n * W, BLOCK - 50n, 36);
    const loss = conversionLoss([
      paidUsdt(ANA, 6n * U, 10_000n * W, BLOCK - 100n, 30),
      conversion(6n * U, 9_997n * W, BLOCK - 90n, 31),
      paidUsdt(BETO, 6n * U, 10_000n * W, BLOCK - 80n, 32),
      memberReplaced(ANA, OUTSIDER, BLOCK - 70n, 33),
      memberReplaced(BETO, DIEGO, BLOCK - 60n, 34),
      later,
    ]);
    expect(loss.byMember).toEqual(
      new Map([
        [OUTSIDER, 3n * W],
        [DIEGO, 10n * W],
      ]),
    );
    expect(loss.byConversion.get(key(later))?.members).toEqual([DIEGO]);
  });

  it("drops a member who leaves: their loss, and their share of the USDT waiting goes to nobody", () => {
    const removed: FundEvent = { eventName: "MemberRemoved", args: { member: ANA, currencyReturned: 0n, dollarReturned: 3n * U }, ...at(BLOCK - 70n, 34) };
    const conv = conversion(9n * U, 14_970n * W, BLOCK - 60n, 35);
    const loss = conversionLoss([
      paidUsdt(ANA, 6n * U, 10_000n * W, BLOCK - 100n, 30),
      conversion(6n * U, 9_997n * W, BLOCK - 95n, 31),
      paidUsdt(ANA, 6n * U, 10_000n * W, BLOCK - 90n, 32),
      paidUsdt(BETO, 6n * U, 10_000n * W, BLOCK - 80n, 33),
      removed,
      conv,
    ]);
    expect(loss.byMember).toEqual(new Map([[BETO, 15n * W]]));
    expect(loss.byConversion.get(key(conv))).toEqual({ difference: 15n * W, members: [BETO], shares: new Map([[BETO, 15n * W]]) });
  });

  it("takes out exactly what a member who leaves took, with uneven amounts waiting, so no speck is left to a later conversion", () => {
    // 6,000000 and 6,000001 USDT waiting, 3 USDT returned: floored shares would leave a micro-USDT the fund no longer
    // holds, and each later conversion would take it first, naming two members where there was one.
    const all = conversion(9_000_001n, 15_000n * W, BLOCK - 60n, 35);
    const later = conversion(6n * U, 9_994n * W, BLOCK - 40n, 37);
    const loss = conversionLoss([
      paidUsdt(BETO, 6_000_000n, 10_000n * W, BLOCK - 90n, 31),
      paidUsdt(CARLA, 6_000_001n, 10_000n * W, BLOCK - 80n, 32),
      { eventName: "MemberRemoved", args: { member: ANA, currencyReturned: 0n, dollarReturned: 3n * U }, ...at(BLOCK - 70n, 33) },
      all,
      paidUsdt(DIEGO, 6n * U, 10_000n * W, BLOCK - 50n, 36),
      later,
    ]);
    expect(loss.byConversion.get(key(all))?.members).toEqual([BETO, CARLA]);
    expect(loss.byConversion.get(key(later))).toEqual({ difference: 6n * W, members: [DIEGO], shares: new Map([[DIEGO, 6n * W]]) });
  });
});

describe("closeShares", () => {
  it("splits both balances in proportion to contributions, and measures how uneven they are", () => {
    const fund = fundSnapshot({
      contributed: [50_000n * WARS_UNIT, 30_000n * WARS_UNIT, 20_000n * WARS_UNIT],
      totalContributed: 100_000n * WARS_UNIT,
      currencyBalance: 40_000n * WARS_UNIT,
      dollarBalance: 10n * USDT_UNIT,
    });
    const { shares, spread } = closeShares(fund);
    expect(shares.map((s) => [s.currency, s.dollar])).toEqual([
      [20_000n * WARS_UNIT, 5n * USDT_UNIT],
      [12_000n * WARS_UNIT, 3n * USDT_UNIT],
      [8_000n * WARS_UNIT, 2n * USDT_UNIT],
    ]);
    expect(spread).toBe(30_000n * WARS_UNIT);
  });

  it("splits equally when no one contributed, like the contract", () => {
    const fund = fundSnapshot({ contributed: [0n, 0n, 0n], totalContributed: 0n, currencyBalance: 9n, dollarBalance: 3n });
    expect(closeShares(fund).shares.map((s) => [s.currency, s.dollar])).toEqual([
      [3n, 1n],
      [3n, 1n],
      [3n, 1n],
    ]);
  });
});

/** The weeks the weekly summaries and weeklyPaid tests tell events by. */
const WEEK = 604_800n;
/** fundSnapshot() is read at BLOCK, the last block of its week 2: with one block a second, this is the first. */
const FIRST = BLOCK - WEEK + 1n;
const weekOf = (event: FundEvent) => (event.blockNumber >= FIRST ? 2n : event.blockNumber >= FIRST - WEEK ? 1n : 0n);
const at = (block: bigint, tx: number, logIndex = 0) => ({ blockNumber: block, transactionHash: pad(toHex(tx), { size: 32 }) as Hash, logIndex });
const contribution = (member: Address, credited: bigint, block: bigint, tx: number): FundEvent => ({
  eventName: "Contribution",
  args: { member, token: OUTSIDER, amount: credited, credited: credited },
  ...at(block, tx),
});
const payment = (member: Address, amount: bigint, block: bigint, tx: number, logIndex: number): FundEvent => ({
  eventName: "Payment",
  args: { member, amount },
  ...at(block, tx, logIndex),
});
const executed = (id: bigint, block: bigint, tx: number, logIndex: number): FundEvent => ({
  eventName: "ProposalExecuted",
  args: { id },
  ...at(block, tx, logIndex),
});

describe("weeklyPaid: what each member put in, week by week (weekly-dues design)", () => {
  const W = WARS_UNIT;
  const U = USDT_UNIT;
  /** Units of a thousandth of a wARS, for the fee's decimals. */
  const mW = W / 1_000n;
  /** A block `weekOf` puts in `week`. */
  const inWeek = (week: bigint, offset = 10n) => FIRST + (week - 2n) * WEEK + offset;
  const paid = (events: FundEvent[], fund = fundSnapshot(), giveBacks?: ReadonlySet<bigint>) =>
    weeklyPaid({ fund, events, weekOf, ...(giveBacks === undefined ? {} : { giveBacks }) });

  it("counts each contribution in the week it was sent, by what it credited", () => {
    const weeks = paid([
      contribution(ANA, 10_000n * W, inWeek(0n), 10),
      contribution(BETO, 10_000n * W, inWeek(1n), 11),
      contribution(ANA, 5_000n * W, inWeek(2n), 12),
    ]);
    expect(weeks).toEqual(
      new Map([
        [
          ANA,
          new Map([
            [0n, 10_000n * W],
            [2n, 5_000n * W],
          ]),
        ],
        [BETO, new Map([[1n, 10_000n * W]])],
      ]),
    );
    expect(weeks.has(CARLA)).toBe(false);
  });

  it("takes a v1 give-back off the week it was paid, and a conversion's loss off the week it converted", () => {
    // Carla's USDT were credited 10.000 in week 1, and converting them in week 2 brought 9.940: 60 lost. That week she was
    // also given 3.000 back, by proposal 4.
    const events: FundEvent[] = [
      { eventName: "Contribution", args: { member: CARLA, token: USDT, amount: 6n * U, credited: 10_000n * W }, ...at(inWeek(1n), 40) },
      { eventName: "Conversion", args: { dollarIn: 6n * U, currencyOut: 9_940n * W }, ...at(inWeek(2n), 41) },
      payment(CARLA, 3_000n * W, inWeek(2n, 20n), 42, 0),
      executed(4n, inWeek(2n, 20n), 42, 1),
    ];
    expect(paid(events, fundSnapshot(), new Set([4n]))).toEqual(
      new Map([
        [
          CARLA,
          new Map([
            [1n, 10_000n * W],
            [2n, -3_060n * W],
          ]),
        ],
      ]),
    );
    // With no proposal marked, a payment is a payment: only the conversion's loss comes off.
    expect(paid(events).get(CARLA)).toEqual(
      new Map([
        [1n, 10_000n * W],
        [2n, -60n * W],
      ]),
    );
  });

  it("puts a conversion's gain in the week it converted, as what the member put in", () => {
    const events: FundEvent[] = [
      { eventName: "Contribution", args: { member: CARLA, token: USDT, amount: 6n * U, credited: 10_000n * W }, ...at(inWeek(0n), 40) },
      { eventName: "Conversion", args: { dollarIn: 6n * U, currencyOut: 10_030n * W }, ...at(inWeek(1n), 41) },
    ];
    expect(paid(events).get(CARLA)).toEqual(
      new Map([
        [0n, 10_000n * W],
        [1n, 30n * W],
      ]),
    );
  });

  it("counts a v2 dollar contribution in the week it was sent, at what its conversion credited or, still pending, at its TWAP value net of the fee", () => {
    // Ana's 6 USDT of week 1 are converted in week 2, credited 9.975 once the fee was set aside. Beto's 6 USDT of week 2 are
    // still pending, worth 10.020 at the TWAP: 9.994,95 net of the fee.
    const fund = fundSnapshotWithPending([0n, 6n * U, 0n], { pendingValue: [0n, 10_020n * W, 0n] });
    const weeks = paid(
      [dollarIn(ANA, 6n * U, inWeek(1n), 50), dollarIn(BETO, 6n * U, inWeek(2n), 51), convertedFor(ANA, 6n * U, 10_000n * W, 9_975n * W, inWeek(2n, 20n), 52)],
      fund,
    );
    expect(weeks).toEqual(
      new Map([
        [ANA, new Map([[1n, 9_975n * W]])],
        [BETO, new Map([[2n, 9_994_950n * mW]])],
      ]),
    );
  });

  it("takes a v2 contribution given back off the week it was given back", () => {
    const events: FundEvent[] = [
      contribution(CARLA, 10_000n * W, inWeek(1n), 60),
      { eventName: "ContributionGivenBack", args: { member: CARLA, amount: 2_000n * W }, ...at(inWeek(2n), 61) },
    ];
    expect(paid(events, fundSnapshotV2()).get(CARLA)).toEqual(
      new Map([
        [1n, 10_000n * W],
        [2n, -2_000n * W],
      ]),
    );
  });

  it("never takes a v2 payment off, whatever giveBacks says: a v2 give-back is its own event", () => {
    const events = [contribution(CARLA, 10_000n * W, inWeek(1n), 60), payment(CARLA, 3_000n * W, inWeek(2n), 62, 0), executed(5n, inWeek(2n), 62, 1)];
    expect(paid(events, fundSnapshotV2(), new Set([5n])).get(CARLA)).toEqual(new Map([[1n, 10_000n * W]]));
  });

  it("moves a member's weeks to their new account, and drops a member who leaves", () => {
    const removed: FundEvent = { eventName: "MemberRemoved", args: { member: BETO, currencyReturned: 0n, dollarReturned: 0n }, ...at(inWeek(2n), 74) };
    const weeks = paid([
      contribution(ANA, 10_000n * W, inWeek(0n), 70),
      contribution(BETO, 10_000n * W, inWeek(1n), 71),
      contribution(ANA, 5_000n * W, inWeek(1n, 20n), 72),
      memberReplaced(ANA, OUTSIDER, inWeek(1n, 30n), 73),
      removed,
      contribution(OUTSIDER, 2_000n * W, inWeek(2n, 20n), 75),
    ]);
    expect(weeks).toEqual(
      new Map([
        [
          OUTSIDER,
          new Map([
            [0n, 10_000n * W],
            [1n, 5_000n * W],
            [2n, 2_000n * W],
          ]),
        ],
      ]),
    );
  });
});

describe("weekSummary: the photo of a week that closed (spec, 9.4)", () => {
  const proposal = (id: bigint, a: Address, amount: bigint, note: string, block: bigint, tx: number, action = 0): FundEvent => ({
    eventName: "ProposalCreated",
    args: { id, action, a, b: OUTSIDER, amount, proposer: ANA, note },
    ...at(block, tx),
  });
  const summary = (fund = fundSnapshot(), events: FundEvent[] = []) =>
    weekSummary({ fund, balance: 85_000n * WARS_UNIT, weeklyFee: FEE, events, first: FIRST, weekOf });

  it("takes what converting a member's USDT lost off what they put in (conversion-loss design)", () => {
    // Week 2: Ana and Beto put in the fee in wARS, and Carla in USDT credited at 10.000 that converting brought 9.940.
    const facts = summary(fundSnapshot(), [
      contribution(ANA, FEE, FIRST + 5n, 38),
      contribution(BETO, FEE, FIRST + 6n, 39),
      { eventName: "Contribution", args: { member: CARLA, token: USDT, amount: 6n * USDT_UNIT, credited: 10_000n * WARS_UNIT }, ...at(FIRST + 10n, 40) },
      { eventName: "Conversion", args: { dollarIn: 6n * USDT_UNIT, currencyOut: 9_940n * WARS_UNIT }, ...at(FIRST + 20n, 41) },
    ]);
    expect(facts.dues).toEqual([
      { member: ANA, owed: 0n },
      { member: BETO, owed: 0n },
      { member: CARLA, owed: 60n * WARS_UNIT },
    ]);
  });

  it("adds up the week's contributions and lists its reimbursements and payments, each payment with its proposal's note", () => {
    const facts = summary(fundSnapshot(), [
      contribution(ANA, 10_000n * WARS_UNIT, FIRST - 5n, 10), // week 1's: not in this summary, and Ana owes week 2's fee
      proposal(0n, CARLA, 8_000n * WARS_UNIT, "las pelotas", FIRST - 100n, 11), // proposed the week before
      proposal(1n, BETO, 3_000n * WARS_UNIT, "el asado", FIRST + 5n, 12),
      contribution(BETO, 10_000n * WARS_UNIT, FIRST + 10n, 13),
      contribution(CARLA, 10_050n * WARS_UNIT, FIRST + 20n, 14),
      reimbursed(ANA, 45_000n * WARS_UNIT, ref(1), FIRST + 30n, 15),
      // Both executed in one transaction (a batch): each payment goes with the execution that follows it.
      payment(CARLA, 8_000n * WARS_UNIT, FIRST + 40n, 16, 0),
      executed(0n, FIRST + 40n, 16, 1),
      payment(BETO, 3_000n * WARS_UNIT, FIRST + 40n, 16, 2),
      executed(1n, FIRST + 40n, 16, 3),
      converted(5n * USDT_UNIT, FIRST + 50n, 17), // the group doesn't need it: left out
    ]);
    expect(facts).toEqual({
      week: 2n,
      block: BLOCK,
      startsAt: 1_791_000_000n + 2n * WEEK,
      endsAt: 1_791_000_000n + 3n * WEEK,
      balance: 85_000n * WARS_UNIT,
      dues: [
        { member: ANA, owed: FEE },
        { member: BETO, owed: 0n },
        { member: CARLA, owed: 0n },
      ],
      duesOfTheWeek: true,
      contributed: 20_050n * WARS_UNIT,
      reimbursements: [{ member: ANA, amount: 45_000n * WARS_UNIT }],
      payments: [
        { member: CARLA, amount: 8_000n * WARS_UNIT, note: "las pelotas", givenBack: false },
        { member: BETO, amount: 3_000n * WARS_UNIT, note: "el asado", givenBack: false },
      ],
      joined: [],
    });
  });

  it("takes what was given back off the dues, and tells the payments that gave a contribution back (spec, 7.3)", () => {
    // Everyone put in week 2's fee, and proposal 4 gave Carla 10.000 back that week, in the same batch as the pitch.
    const fund = fundSnapshot();
    const events = [
      contribution(ANA, FEE, FIRST + 1n, 9),
      contribution(BETO, FEE, FIRST + 2n, 10),
      contribution(CARLA, FEE, FIRST + 3n, 11),
      proposal(3n, BETO, 80_000n * WARS_UNIT, "la cancha", FIRST + 5n, 12),
      proposal(4n, CARLA, 10_000n * WARS_UNIT, "deposité en otro fondo", FIRST + 6n, 13),
      payment(BETO, 80_000n * WARS_UNIT, FIRST + 40n, 16, 0),
      executed(3n, FIRST + 40n, 16, 1),
      payment(CARLA, 10_000n * WARS_UNIT, FIRST + 40n, 16, 2),
      executed(4n, FIRST + 40n, 16, 3),
    ];
    const facts = (giveBacks?: ReadonlySet<bigint>) =>
      weekSummary({ fund, balance: 0n, weeklyFee: FEE, events, first: FIRST, weekOf, ...(giveBacks === undefined ? {} : { giveBacks }) });
    expect(facts(new Set([4n])).payments).toEqual([
      { member: BETO, amount: 80_000n * WARS_UNIT, note: "la cancha", givenBack: false },
      { member: CARLA, amount: 10_000n * WARS_UNIT, note: "deposité en otro fondo", givenBack: true },
    ]);
    expect(facts(new Set([4n])).dues.map((d) => d.owed)).toEqual([0n, 0n, 10_000n * WARS_UNIT]);
    expect(facts().dues.map((d) => d.owed)).toEqual([0n, 0n, 0n]); // with no proposal marked, a payment is a payment
  });

  it("keeps who owes in a week where nothing happened", () => {
    // Ana put in three fees in week 1, and no one put in anything in week 2: she's paid ahead, the others owe its fee.
    const facts = summary(fundSnapshot(), [contribution(ANA, 3n * FEE, FIRST - 5n, 10)]);
    expect(facts).toMatchObject({ contributed: 0n, reimbursements: [], payments: [], joined: [] });
    expect(facts.dues).toEqual([
      { member: ANA, owed: 0n },
      { member: BETO, owed: FEE },
      { member: CARLA, owed: FEE },
    ]);
  });

  it("says who joined in the week, and charges them that whole week only", () => {
    const fund = fundSnapshot({ members: [...MEMBERS, OUTSIDER], contributed: [30_000n * WARS_UNIT, 30_000n * WARS_UNIT, 30_000n * WARS_UNIT, 0n] });
    const facts = summary(fund, [memberAdded(OUTSIDER, FIRST + 100n)]);
    expect(facts.joined).toEqual([OUTSIDER]);
    expect(facts.dues.at(-1)).toEqual({ member: OUTSIDER, owed: FEE });
  });

  it("owes nothing to whoever paid ahead", () => {
    // Each put in three fees in week 1: week 1's, week 2's and week 3's.
    const facts = summary(fundSnapshot(), [
      contribution(ANA, 3n * FEE, FIRST - 7n, 10),
      contribution(BETO, 3n * FEE, FIRST - 6n, 11),
      contribution(CARLA, 3n * FEE, FIRST - 5n, 12),
    ]);
    expect(facts.dues.map((d) => d.owed)).toEqual([0n, 0n, 0n]);
  });

  describe("in version 2", () => {
    const W = WARS_UNIT;
    const U = USDT_UNIT;
    /** Units of a thousandth of a wARS, for the fee's decimals. */
    const mW = W / 1_000n;

    it("counts a converted dollar contribution by what its conversion credited, in the week it arrived", () => {
      const facts = summary(fundSnapshotV2(), [
        dollarIn(ANA, 6n * U, FIRST + 10n, 40),
        dollarIn(BETO, 4n * U, FIRST + 20n, 41),
        // Carla put in 10.000 in pesos: 9.975 credited once the fee was set aside.
        { eventName: "Contribution", args: { member: CARLA, token: WARS, amount: 10_000n * W, credited: 9_975n * W }, ...at(FIRST + 25n, 42) },
        // One swap for Ana's and Beto's, each credited their part less the fee.
        convertedFor(ANA, 6n * U, 9_990n * W, 9_965_025n * mW, FIRST + 30n, 43, 0),
        convertedFor(BETO, 4n * U, 6_660n * W, 6_643_350n * mW, FIRST + 30n, 43, 1),
      ]);
      expect(facts.contributed).toBe(9_965_025n * mW + 6_643_350n * mW + 9_975n * W);
    });

    it("counts one still pending at the close at its TWAP value, net of the fee", () => {
      // Beto's 6 USDT are worth 10.020 at the TWAP as the week closes: 9.994,95 once converting them sets the fee aside.
      const fund = fundSnapshotWithPending([0n, 6n * U, 0n], { pendingValue: [0n, 10_020n * W, 0n] });
      expect(summary(fund, [dollarIn(BETO, 6n * U, FIRST + 10n, 40)]).contributed).toBe(9_994_950n * mW);
    });

    it("doesn't count again last week's dollars converted this week", () => {
      // Ana's 6 USDT of last week and 4 of this one, converted together this week into 16.608,375 credited: last week's
      // get 6/10 of it (counted in last week's summary, while they were pending), this week's the 6.643,35 left.
      const facts = summary(fundSnapshotV2(), [
        dollarIn(ANA, 6n * U, FIRST - 100n, 30),
        dollarIn(ANA, 4n * U, FIRST + 10n, 40),
        convertedFor(ANA, 10n * U, 16_650n * W, 16_608_375n * mW, FIRST + 30n, 41),
      ]);
      expect(facts.contributed).toBe(6_643_350n * mW);
    });

    it("counts nothing for the pending dollars of a member who left", () => {
      // Carla's 6 USDT went back to her with her removal. Added back, she has 4 USDT pending worth 6.680: only those count,
      // never the first ones on top, at her new pending value.
      const fund = fundSnapshotWithPending([0n, 0n, 4n * U], {
        contributed: [30_000n * W, 30_000n * W, 0n],
        totalContributed: 60_000n * W,
        pendingValue: [0n, 0n, 6_680n * W],
      });
      const facts = summary(fund, [
        dollarIn(CARLA, 6n * U, FIRST + 10n, 40),
        { eventName: "MemberRemoved", args: { member: CARLA, currencyReturned: 0n, dollarReturned: 6n * U }, ...at(FIRST + 20n, 41) },
        memberAdded(CARLA, FIRST + 30n, 42),
        dollarIn(CARLA, 4n * U, FIRST + 40n, 43),
      ]);
      expect(facts.contributed).toBe(6_663_300n * mW);
      expect(facts.joined).toEqual([CARLA]);
    });

    it("lists a v2 contribution given back among the week's payments", () => {
      // Everyone put in week 2's fee. One batch: proposal 3 pays the pitch to Beto, and proposal 4 (a GiveBack) gives Carla
      // back 10.000, which comes off what she put in that week: she owes its fee, 10.000.
      const fund = fundSnapshotV2();
      const events: FundEvent[] = [
        contribution(ANA, FEE, FIRST + 1n, 9),
        contribution(BETO, FEE, FIRST + 2n, 10),
        contribution(CARLA, FEE, FIRST + 3n, 11),
        proposal(3n, BETO, 8_000n * W, "las pelotas", FIRST + 5n, 12),
        proposal(4n, CARLA, 10_000n * W, "deposité en otro fondo", FIRST + 6n, 13, 8),
        payment(BETO, 8_000n * W, FIRST + 40n, 16, 0),
        executed(3n, FIRST + 40n, 16, 1),
        { eventName: "ContributionGivenBack", args: { member: CARLA, amount: 10_000n * W }, ...at(FIRST + 40n, 16, 2) },
        executed(4n, FIRST + 40n, 16, 3),
      ];
      const facts = weekSummary({ fund, balance: 0n, weeklyFee: FEE, events, first: FIRST, weekOf, giveBacks: new Set([4n]) });
      expect(facts.payments).toEqual([
        { member: BETO, amount: 8_000n * W, note: "las pelotas", givenBack: false },
        { member: CARLA, amount: 10_000n * W, note: "deposité en otro fondo", givenBack: true },
      ]);
      expect(facts.dues.map((d) => d.owed)).toEqual([0n, 0n, 10_000n * W]);
    });
  });
});
