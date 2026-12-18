import { USDT, WARS } from "@tesoreria/agent";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type Address, getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { WeekList } from "../src/components/week-list";
import { ProgressBar, WeekProgress, WeekRows } from "../src/components/week-progress";
import { WARS_UNIT } from "../src/lib/format";
import { countPaid, type FundView, type MemberRow } from "../src/lib/fund-view";
import { es } from "./support/messages";

const FUND = getAddress("0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD");

function rows(owed: readonly bigint[]): MemberRow[] {
  return owed.map((owes, i) => ({
    position: i + 1,
    member: getAddress(`0x${(i + 1).toString(16).padStart(40, "0")}`) as Address,
    name: `Miembro ${i + 1}`,
    isMe: false,
    owed: owes,
  }));
}

function view(memberRows: MemberRow[]): FundView {
  return {
    address: FUND,
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    closed: false,
    balance: 120_000n * WARS_UNIT,
    version: 1,
    currency: WARS,
    dollar: USDT,
    feeBps: 0,
    balanceCap: 450_000n * WARS_UNIT,
    counted: 120_000n * WARS_UNIT,
    weeklyFee: 10_000n * WARS_UNIT,
    weeklyCap: 60_000n * WARS_UNIT,
    spentThisWeek: 45_000n * WARS_UNIT,
    leftThisWeek: 15_000n * WARS_UNIT,
    votesRequired: 5,
    week: 2n,
    rows: memberRows,
    me: null,
  };
}

const FIVE_OF_EIGHT = rows([0n, 0n, 0n, 0n, 0n, 10_000n * WARS_UNIT, 10_000n * WARS_UNIT, 5_000n * WARS_UNIT]);

const segments = (html: string) => html.match(/<span[^>]*data-segment[^>]*>/g) ?? [];
const bar = (filled: number, total: number, tone?: "default" | "onBrand") =>
  renderToStaticMarkup(createElement(ProgressBar, { filled, total, tone }));

describe("countPaid: who has this week's dues paid", () => {
  it("counts the rows that owe nothing", () => {
    expect(countPaid(rows([0n, 0n, 5n]))).toBe(2);
  });
});

describe("ProgressBar: one segment a member, or one fraction for a big group", () => {
  it("draws a segment a member, the paid ones in the brand's blue, hidden from screen readers", () => {
    const html = bar(5, 8);
    expect(html).toMatch(/^<div[^>]*aria-hidden="true"/);
    const all = segments(html);
    expect(all).toHaveLength(8);
    const filled = all.filter((segment) => segment.includes('data-filled="true"'));
    expect(filled).toHaveLength(5);
    expect(filled.every((segment) => segment.includes("bg-primary"))).toBe(true);
    const empty = all.filter((segment) => !segment.includes('data-filled="true"'));
    expect(empty.every((segment) => segment.includes("bg-tint") && !segment.includes("bg-primary"))).toBe(true);
  });

  it("draws one continuous bar with the fraction past 12 members, where segments would be slivers", () => {
    const html = bar(12, 30);
    expect(segments(html)).toHaveLength(0);
    expect(html).toContain("width:40%");
  });

  it("draws segments up to 12 members and one continuous bar from 13", () => {
    expect(segments(bar(3, 12))).toHaveLength(12);
    const thirteen = bar(3, 13);
    expect(segments(thirteen)).toHaveLength(0);
    expect(thirteen).toContain("width:");
  });

  it("draws nothing for a fund without members", () => {
    expect(bar(0, 0)).toBe("");
  });

  it("draws in white on the brand's blue", () => {
    const all = segments(bar(5, 8, "onBrand"));
    const filled = all.filter((segment) => segment.includes('data-filled="true"'));
    const empty = all.filter((segment) => !segment.includes('data-filled="true"'));
    expect(filled.every((segment) => /\bbg-white(?!\/)/.test(segment))).toBe(true);
    expect(empty.every((segment) => segment.includes("bg-white/25"))).toBe(true);
  });
});

describe("WeekProgress: the week's sentence and its bar", () => {
  it("says how many of the members paid", () => {
    const html = renderToStaticMarkup(createElement(WeekProgress, { view: view(FIVE_OF_EIGHT), m: es }));
    expect(html).toContain("Pagaron la cuota 5 de 8.");
    expect(segments(html)).toHaveLength(8);
  });

  it("says nothing and draws no bar for a fund without rows, never \"0 de 0\"", () => {
    expect(renderToStaticMarkup(createElement(WeekProgress, { view: view([]), m: es }))).toBe("");
  });
});

describe("WeekList: the title, the dues, the sentence and the rows", () => {
  it("puts them in that order", () => {
    const html = renderToStaticMarkup(createElement(WeekList, { view: view(FIVE_OF_EIGHT), m: es, fundCountry: "AR" }));
    const at = ["Esta semana", "Cuota semanal de", "Pagaron la cuota 5 de 8.", "Miembro 1"].map((text) => html.indexOf(text));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });
});

describe("WeekRows: one row a member", () => {
  it("drops what a member owes below the name when the row is too narrow, so a phone never scrolls sideways", () => {
    const html = renderToStaticMarkup(createElement(WeekRows, { view: view(FIVE_OF_EIGHT), m: es, fundCountry: "AR" }));
    expect(html).toMatch(/<li class="[^"]*\bflex-wrap\b/);
    const owes = html.match(/<span class="([^"]*)">falta pagar/)?.[1] ?? "";
    expect(owes.split(" ")).toEqual(expect.arrayContaining(["ml-auto", "text-right", "tabular-nums"]));
    expect(owes).not.toMatch(/\bmoney\b/);
    expect(html).toMatch(/<span class="[^"]*\bbreak-words\b[^"]*"><span>Miembro 1</);
  });
});
