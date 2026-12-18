import { type Address, getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { buildFundView, lastPaidWeek } from "../src/lib/fund-view";
import { ANA, BETO, CARO, USDT_UNIT, WARS, snapshot, weeks } from "./support/fixtures";
import { en, es } from "./support/messages";

const NAMES = new Map<Address, string>([
  [ANA, "Ana"],
  [BETO, "Beto"],
]);
const FEE = 10_000n * WARS;

function view(
  change: Parameters<typeof snapshot>[0] = {},
  viewer: Address | null = ANA,
  { paid = new Map(), joined = new Map() }: { paid?: ReadonlyMap<Address, ReadonlyMap<bigint, bigint>>; joined?: ReadonlyMap<Address, bigint> } = {},
  m = es,
) {
  return buildFundView({
    snapshot: snapshot(change),
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    balance: 100_000n * WARS,
    weeklyFee: FEE,
    joined,
    paid,
    names: NAMES,
    viewer,
    m,
  });
}

describe("buildFundView", () => {
  it("says the contract's week, counted from 0", () => {
    expect(view().week).toBe(2n);
  });

  it("lists the members in the contract's order, with what each still owes this week", () => {
    // Week 2: Ana and Beto paid every week's fee; Caro paid week 0's only, and owes week 2's, not weeks 1 and 2 together.
    const paid = weeks([
      [ANA, 0n, FEE],
      [ANA, 1n, FEE],
      [ANA, 2n, FEE],
      [BETO, 0n, FEE],
      [BETO, 1n, FEE],
      [BETO, 2n, FEE],
      [CARO, 0n, FEE],
    ]);
    const { rows, me } = view({ contributed: [30_000n * WARS, 30_000n * WARS, 10_000n * WARS], totalContributed: 70_000n * WARS }, ANA, { paid });
    expect(rows).toEqual([
      { position: 1, member: ANA, name: "Ana", isMe: true, owed: 0n },
      { position: 2, member: BETO, name: "Beto", isMe: false, owed: 0n },
      { position: 3, member: CARO, name: "Miembro 3", isMe: false, owed: FEE },
    ]);
    expect(me?.owed).toBe(0n);
  });

  it("names a member without a name in the page's language: Member N in English", () => {
    const { rows } = view({}, ANA, {}, en);
    expect(rows.map((row) => row.name)).toEqual(["Ana", "Beto", "Member 3"]);
  });

  it("charges a member who joined this week this week's whole fee", () => {
    const { rows } = view({ contributed: [30_000n * WARS, 30_000n * WARS, 0n], totalContributed: 60_000n * WARS }, ANA, { joined: new Map([[CARO, 2n]]) });
    expect(rows[2]?.owed).toBe(FEE);
  });

  it("gives your part if it closed today in proportion to what you put in, or equal parts if no one did", () => {
    const uneven = view({ contributed: [30_000n * WARS, 30_000n * WARS, 10_000n * WARS], totalContributed: 70_000n * WARS });
    expect(uneven.me?.share).toBe((100_000n * WARS * 30_000n * WARS) / (70_000n * WARS));
    const none = view({ contributed: [0n, 0n, 0n], totalContributed: 0n }, BETO);
    expect(none.me?.share).toBe((100_000n * WARS) / 3n);
    expect(view({}, null).me).toBeNull();
    expect(view({}, getAddress("0x0000000000000000000000000000000000000bad")).me).toBeNull();
  });

  it("says what you paid ahead from 1 % of a weekly fee up; below that it's Aportar's margin on USDT", () => {
    // The fixture's fund is in week 2: what Ana put in this week over its fee is paid ahead.
    const ahead = (put: bigint) => view({}, ANA, { paid: weeks([[ANA, 2n, put]]) }).me?.ahead;
    expect(ahead(11_000n * WARS)).toBe(1_000n * WARS);
    expect(ahead(10_100n * WARS)).toBe(100n * WARS);
    expect(ahead(10_099n * WARS)).toBe(0n);
    expect(ahead(10_000n * WARS)).toBe(0n);
    expect(ahead(9_000n * WARS)).toBe(0n); // Owes instead.
  });

  it("takes a week below what was asked as not put in, while your part stays the contract's", () => {
    // Ana put in week 2's fee and 1.000 of it went: given back, or lost converting her USDT.
    // Fund._split still counts what she contributed: the contract can't lower it.
    const contributed = [30_000n * WARS, 30_000n * WARS, 30_000n * WARS];
    const { rows, me } = view({ contributed, totalContributed: 90_000n * WARS }, ANA, { paid: weeks([[ANA, 2n, FEE - 1_000n * WARS]]) });
    expect(rows[0]?.owed).toBe(1_000n * WARS);
    expect(me).toEqual({ owed: 1_000n * WARS, ahead: 0n, share: (100_000n * WARS * contributed[0]!) / (90_000n * WARS) });
  });

  it("after paying what Aportar asked, a conversion that lost up to 0,3 % leaves no debt and nothing ahead; one that lost more than that and $ 50 does", () => {
    // Week 0: Ana sent the fee plus Aportar's 0,3 %, credited at 10.030, and converting it lost `loss` that same week.
    const after = (loss: bigint) =>
      view(
        { week: 0n, contributed: [10_030n * WARS, 10_000n * WARS, 10_000n * WARS], totalContributed: 30_030n * WARS },
        ANA,
        { paid: weeks([[ANA, 0n, 10_030n * WARS - loss]]) },
      ).me;
    expect(after((2_407n * WARS) / 100n)).toMatchObject({ owed: 0n, ahead: 0n }); // 0,24 %, the worst measured.
    expect(after(100n * WARS)).toMatchObject({ owed: 70n * WARS, ahead: 0n });
  });

  it("a v2 member's share counts their own pending dollars", () => {
    // Caro's 6 USDT are still pending, worth 10.000 at the TWAP: the close gives them back to her whole, and splits the
    // rest of the balance (90.000) by what each contributed, or in equal parts if no one did.
    const share = (viewer: Address, contributed: bigint[]) =>
      view(
        {
          version: 2,
          feeBps: 25,
          contributed,
          totalContributed: contributed.reduce((a, b) => a + b, 0n),
          pendingDollar: [0n, 0n, 6n * USDT_UNIT],
          pendingValue: [0n, 0n, 10_000n * WARS],
          totalPendingDollar: 6n * USDT_UNIT,
          dollarBalance: 6n * USDT_UNIT,
        },
        viewer,
      ).me?.share;
    expect(share(ANA, [30_000n * WARS, 30_000n * WARS, 0n])).toBe(45_000n * WARS);
    expect(share(CARO, [30_000n * WARS, 30_000n * WARS, 0n])).toBe(10_000n * WARS);
    expect(share(CARO, [30_000n * WARS, 30_000n * WARS, 20_000n * WARS])).toBe((90_000n * WARS * 20_000n) / 80_000n + 10_000n * WARS);
    expect(share(ANA, [0n, 0n, 0n])).toBe(30_000n * WARS);
    expect(share(CARO, [0n, 0n, 0n])).toBe(40_000n * WARS);
  });

  it("says what's left of the week's cap, never below zero", () => {
    expect(view({ spentThisWeek: 45_000n * WARS }).leftThisWeek).toBe(15_000n * WARS);
    expect(view({ spentThisWeek: 70_000n * WARS, weeklyCap: 60_000n * WARS }).leftThisWeek).toBe(0n);
  });
});

describe("lastPaidWeek: the last week anyone paid into the fund", () => {
  it("finds the last week anyone paid in, across members", () => {
    expect(lastPaidWeek(weeks([[ANA, 1n, FEE], [ANA, 3n, FEE], [BETO, 2n, FEE]]))).toBe(3n);
  });

  it("is null for a fund nobody paid into", () => {
    expect(lastPaidWeek(new Map())).toBeNull();
  });

  it("skips weeks a give-back left at zero or below", () => {
    expect(lastPaidWeek(weeks([[ANA, 2n, FEE], [ANA, 3n, FEE], [ANA, 3n, -FEE], [CARO, 4n, -FEE]]))).toBe(2n);
  });
});
