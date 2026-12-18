import { USDT, WARS } from "@tesoreria/agent";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type Address, getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { LiveFundCard } from "../src/components/live-fund-card";
import { WARS_UNIT } from "../src/lib/format";
import type { FundView } from "../src/lib/fund-view";
import { messagesFor } from "../src/lib/i18n/messages";
import { es } from "./support/messages";

function view(): FundView {
  const owed = [0n, 0n, 0n, 10_000n * WARS_UNIT, 5_000n * WARS_UNIT];
  return {
    address: getAddress("0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD"),
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    closed: false,
    balance: 146_050n * WARS_UNIT + 37n * (WARS_UNIT / 100n),
    version: 1,
    currency: WARS,
    dollar: USDT,
    feeBps: 0,
    balanceCap: 450_000n * WARS_UNIT,
    counted: 146_050n * WARS_UNIT,
    weeklyFee: 10_000n * WARS_UNIT,
    weeklyCap: 60_000n * WARS_UNIT,
    spentThisWeek: 0n,
    leftThisWeek: 60_000n * WARS_UNIT,
    votesRequired: 3,
    week: 2n,
    rows: owed.map((owes, i) => ({
      position: i + 1,
      member: getAddress(`0x${(i + 1).toString(16).padStart(40, "0")}`) as Address,
      name: `Miembro ${i + 1}`,
      isMe: false,
      owed: owes,
    })),
    me: null,
  };
}

describe("LiveFundCard: the portada's real fund, in a blue card", () => {
  const html = renderToStaticMarkup(createElement(LiveFundCard, { name: "Fútbol de los jueves", view: view(), m: es, fundCountry: "AR" }));

  it("sits on the brand's blue", () => {
    expect(html).toMatch(/^<section class="[^"]*\bbg-primary\b/);
  });

  it("says it's live, with the balance's cents in white", () => {
    expect(html).toContain("Fútbol de los jueves, en vivo.");
    expect(html).toMatch(/146\.050<span class="[^"]*text-white[^"]*">,37<\/span>/);
    expect(html).not.toContain("text-muted\">,37");
  });

  it("says how many paid and marks each of them", () => {
    expect(html).toContain("Pagaron la cuota 3 de 5.");
    expect(html.match(/role="img" aria-label="pagó"/g)).toHaveLength(3);
  });

  it("shows the balance alone for a fund without rows: no sentence and no empty list", () => {
    const empty = renderToStaticMarkup(createElement(LiveFundCard, { name: "Fútbol de los jueves", view: { ...view(), rows: [] }, m: es, fundCountry: "AR" }));
    expect(empty).toContain("146.050");
    expect(empty).not.toContain("<ol");
    expect(empty).not.toContain("bg-surface");
  });

  it("sizes the balance to the card's width and its length, so a currency code never pushes it out of the card", () => {
    const english = renderToStaticMarkup(
      createElement(LiveFundCard, { name: "Fútbol de los jueves", view: view(), m: messagesFor("en", "AR"), fundCountry: "AR" }),
    );
    expect(english).toMatch(/<div class="[^"]*@container[^"]*"><p[^>]*>Fútbol de los jueves, live\.<\/p><p class="[^"]*\bamount-fit\b[^"]*" style="--amount-chars:12\.5"/);
  });
});
