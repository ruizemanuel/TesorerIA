import { USDT, WARS } from "@tesoreria/agent";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getAddress } from "viem";
import { describe, expect, it, vi } from "vitest";
import { FundHeader } from "../src/components/fund-header";
import { WARS_UNIT } from "../src/lib/format";
import type { FundView } from "../src/lib/fund-view";
import { messagesFor } from "../src/lib/i18n/messages";

// The panel links read the path through the app router, which isn't mounted when a test renders on its own.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/f/0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD",
  useSearchParams: () => new URLSearchParams(),
}));

function view(): FundView {
  return {
    address: getAddress("0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD"),
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    closed: false,
    balance: 449_999n * WARS_UNIT + 99n * (WARS_UNIT / 100n),
    version: 1,
    currency: WARS,
    dollar: USDT,
    feeBps: 0,
    balanceCap: 450_000n * WARS_UNIT,
    counted: 449_999n * WARS_UNIT,
    weeklyFee: 10_000n * WARS_UNIT,
    weeklyCap: 60_000n * WARS_UNIT,
    spentThisWeek: 0n,
    leftThisWeek: 60_000n * WARS_UNIT,
    votesRequired: 5,
    week: 2n,
    rows: [],
    me: null,
  };
}

describe("FundHeader: the balance at the top of a fund", () => {
  it("sizes the balance to its column's width and its length, so a long one never scrolls the page sideways", () => {
    const html = renderToStaticMarkup(createElement(FundHeader, { view: view(), readOnly: true, m: messagesFor("en", "AR") }));
    expect(html).toMatch(/<div class="[^"]*@container[^"]*">/);
    expect(html).toMatch(/<p class="[^"]*\bamount-fit\b[^"]*" style="--amount-chars:12\.5">ARS/);
  });

  it("shows no pill and no buttons on the public view", () => {
    const html = renderToStaticMarkup(createElement(FundHeader, { view: view(), readOnly: true, m: messagesFor("es", "AR") }));
    expect(html).not.toContain("bg-ok-tint");
    expect(html).not.toContain("bg-owe-tint");
    expect(html).not.toContain("?p=aportar");
    expect(html).not.toContain("?p=gasto");
  });
});
