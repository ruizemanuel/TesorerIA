import { USDT, WARS } from "@tesoreria/agent";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type Address, getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { HomeHero } from "../src/components/home-hero";
import { WARS_UNIT } from "../src/lib/format";
import type { FundView } from "../src/lib/fund-view";
import { es } from "./support/messages";

const FUND = getAddress("0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD");

function view(): FundView {
  return {
    address: FUND,
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    closed: false,
    balance: 146_050n * WARS_UNIT,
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
    votesRequired: 2,
    week: 2n,
    rows: [0n, 10_000n * WARS_UNIT].map((owed, i) => ({
      position: i + 1,
      member: getAddress(`0x${(i + 1).toString(16).padStart(40, "0")}`) as Address,
      name: `Miembro ${i + 1}`,
      isMe: false,
      owed,
    })),
    me: null,
  };
}

describe("HomeHero: the portada's title, its ways in and the live fund", () => {
  it("puts the live fund in a second column beside the title, with a link to it and another to log in", () => {
    const html = renderToStaticMarkup(createElement(HomeHero, { m: es, real: { view: view(), country: "AR", lastPaidWeek: 2n } }));
    expect(html).toMatch(/<h1[^>]*>La plata del grupo, sin tesorero\.<\/h1>/);
    expect(html).toMatch(/^<div class="[^"]*lg:grid-cols-/);
    expect(html).toContain("Fútbol de los jueves, en vivo.");
    expect(html).toMatch(/href="\/crear"[^>]*>Crear un fondo</);
    expect(html).toContain(`href="/f/${FUND}/publico"`);
    expect(html).toMatch(/href="\/entrar"[^>]*>Ya tengo un fondo: entrar</);
  });

  it("stays in one column with Entrar as the second button when the live fund can't be read", () => {
    const html = renderToStaticMarkup(createElement(HomeHero, { m: es, real: null }));
    expect(html).toMatch(/<h1[^>]*>La plata del grupo, sin tesorero\.<\/h1>/);
    expect(html).not.toContain("lg:grid-cols-");
    expect(html).not.toContain("en vivo");
    expect(html).not.toContain("/publico");
    expect(html).toMatch(/href="\/entrar"[^>]*>Entrar</);
  });

  it("keeps the link to the real fund but leaves the card out when nobody paid this week or the last", () => {
    const html = renderToStaticMarkup(createElement(HomeHero, { m: es, real: { view: view(), country: "AR", lastPaidWeek: 0n } }));
    expect(html).not.toContain("lg:grid-cols-");
    expect(html).not.toContain("en vivo");
    expect(html).toMatch(new RegExp(`href="/f/${FUND}/publico"[^>]*>Ver un fondo real<`));
    expect(html).toMatch(/href="\/entrar"[^>]*>Ya tengo un fondo: entrar</);
  });

  it("leaves the card out for a closed fund, which nobody can pay into, even right after a payment", () => {
    const html = renderToStaticMarkup(createElement(HomeHero, { m: es, real: { view: { ...view(), closed: true }, country: "AR", lastPaidWeek: 2n } }));
    expect(html).not.toContain("en vivo");
    expect(html).toContain(`href="/f/${FUND}/publico"`);
  });
});
