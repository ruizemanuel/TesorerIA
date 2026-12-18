import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { HomeJudges } from "../src/components/home-judges";
import { type YourFund, fundTag, homeTarget, paidRecently, yourFunds } from "../src/lib/home";
import { type Messages, messagesFor } from "../src/lib/i18n/messages";
import { en, es } from "./support/messages";

const A = getAddress("0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD");
const B = getAddress("0x00000000000000000000000000000000000f00d1");
const GONE = getAddress("0x000000000000000000000000000000000000dEaD");

const live = (id: string, address: string, name = "Fútbol de los jueves") => ({ id, status: "live" as const, address, name });
const draft = (id: string, name = "Asado") => ({ id, status: "draft" as const, address: null, name });
const deploying = (id: string, name = "Pádel") => ({ id, status: "deploying" as const, address: null, name });
const request = (inviteCode: string, fundId = "f-req", name = "Fútbol de los martes") => ({ fundId, name, inviteCode, requestedAt: new Date() });

describe("homeTarget: where the home page takes someone logged in", () => {
  it("takes them to the last fund they opened, if they're still in it, even when it isn't the first", () => {
    expect(homeTarget({ funds: [live("1", A), live("2", B)], lastFund: B, requests: [] })).toBe(`/f/${B}`);
  });

  it("reads the cookie in any letter case", () => {
    expect(homeTarget({ funds: [live("1", A), live("2", B)], lastFund: B.toLowerCase(), requests: [] })).toBe(`/f/${B}`);
  });

  it("goes to the first live fund when the cookie is missing, junk, or a fund they're no longer in", () => {
    for (const lastFund of [undefined, "", "nope", "0x123", GONE]) {
      expect(homeTarget({ funds: [live("1", A), live("2", B)], lastFund, requests: [] }), String(lastFund)).toBe(`/f/${A}`);
    }
  });

  it("goes to a live fund before any draft, whatever the order", () => {
    expect(homeTarget({ funds: [draft("d1"), live("1", A)], lastFund: undefined, requests: [] })).toBe(`/f/${A}`);
  });

  it("goes to the first draft when there's no live fund, and to one being created the same way", () => {
    expect(homeTarget({ funds: [draft("d1"), draft("d2")], lastFund: undefined, requests: [] })).toBe("/f/borrador/d1");
    expect(homeTarget({ funds: [deploying("d3")], lastFund: undefined, requests: [] })).toBe("/f/borrador/d3");
  });

  it("goes to the invitation of a request when they're in no fund, the first one it's given (the newest)", () => {
    expect(homeTarget({ funds: [], lastFund: undefined, requests: [request("abc")] })).toBe("/invitacion/abc");
    expect(homeTarget({ funds: [], lastFund: undefined, requests: [request("new", "f-new"), request("old", "f-old")] })).toBe("/invitacion/new");
  });

  it("prefers any fund of theirs, even a draft, to a request", () => {
    expect(homeTarget({ funds: [draft("d1")], lastFund: undefined, requests: [request("abc")] })).toBe("/f/borrador/d1");
  });

  it("leaves them on the home page when there's nothing", () => {
    expect(homeTarget({ funds: [], lastFund: A, requests: [] })).toBeNull();
  });
});

describe("yourFunds: the list in Tu cuenta", () => {
  it("marks the fund on screen, with no link, and links the others", () => {
    expect(yourFunds({ funds: [live("1", A), live("2", B, "Pádel")], requests: [], current: A })).toEqual([
      { key: "1", name: "Fútbol de los jueves", href: null, tag: "here" },
      { key: "2", name: "Pádel", href: `/f/${B}`, tag: null },
    ]);
  });

  it("finds the fund on screen in any letter case", () => {
    expect(yourFunds({ funds: [live("1", A)], requests: [], current: getAddress(A).toLowerCase() as `0x${string}` })[0]).toMatchObject({
      href: null,
      tag: "here",
    });
  });

  it("tags drafts, and funds being created, as drafts, linked to the draft's page", () => {
    expect(yourFunds({ funds: [live("1", A), draft("d1"), deploying("d2")], requests: [], current: A }).slice(1)).toEqual([
      { key: "d1", name: "Asado", href: "/f/borrador/d1", tag: "draft" },
      { key: "d2", name: "Pádel", href: "/f/borrador/d2", tag: "draft" },
    ]);
  });

  it("lists open requests last, linked to their invitation, but not one for a fund they're already in", () => {
    const requests = [request("abc", "f-req"), request("xyz", "1", "Fútbol de los jueves")];
    expect(yourFunds({ funds: [live("1", A)], requests, current: A })).toEqual([
      { key: "1", name: "Fútbol de los jueves", href: null, tag: "here" },
      { key: "request:f-req", name: "Fútbol de los martes", href: "/invitacion/abc", tag: "requested" },
    ]);
  });
});

const label = (row: YourFund, m: typeof es) => `${row.name}${fundTag(row, m) ?? ""}`;

describe("the rows of Tus fondos as the panel shows them, in both languages", () => {
  it("with a single fund, shows just the one on screen, tagged as the place they are", () => {
    const rows = yourFunds({ funds: [live("1", A)], requests: [], current: A });
    expect(rows.map((row) => label(row, es))).toEqual(["Fútbol de los jueves · estás acá"]);
    expect(rows.map((row) => label(row, en))).toEqual(["Fútbol de los jueves · you're here"]);
  });

  it("with two live funds, tags only the one on screen and shows the other by its name", () => {
    const rows = yourFunds({ funds: [live("1", A), live("2", B, "Pádel")], requests: [], current: B });
    expect(rows.map((row) => label(row, es))).toEqual(["Fútbol de los jueves", "Pádel · estás acá"]);
    expect(rows.map((row) => label(row, en))).toEqual(["Fútbol de los jueves", "Pádel · you're here"]);
  });

  it("tags a draft and an open request after their names", () => {
    const rows = yourFunds({ funds: [live("1", A), draft("d1")], requests: [request("abc")], current: A });
    expect(rows.map((row) => label(row, es))).toEqual([
      "Fútbol de los jueves · estás acá",
      "Asado · borrador",
      "Fútbol de los martes · pediste sumarte",
    ]);
    expect(rows.map((row) => label(row, en))).toEqual([
      "Fútbol de los jueves · you're here",
      "Asado · draft",
      "Fútbol de los martes · you asked to join",
    ]);
  });

  it("says nothing after a fund's name when it has no tag", () => {
    expect(fundTag({ key: "1", name: "Pádel", href: `/f/${B}`, tag: null }, es)).toBeNull();
  });
});

describe("HomeJudges: the portada's line for the judges", () => {
  const FACTORY = "0xdF3B0d9edCA58Aac7c9Db4F2931f3559daf82020";
  const FACTORY_V2 = "0x1337a61CF7fDeF412E04894FE705d4341878d4d3";

  it("links the two FundFactory contracts, one to each factory's page on Blockscout, and says they are verified", () => {
    const line = (m: Messages) => renderToStaticMarkup(createElement(HomeJudges, { m }));
    const said = (html: string) => html.replace(/<[^>]+>/g, "");
    expect(said(line(es))).toBe("Corre en Celo mainnet, con las FundFactory verificadas (v1 y v2), el agente registrado en ERC-8004 (#9887) y el código abierto.");
    expect(said(line(en))).toBe("Runs on Celo mainnet, with the verified FundFactory contracts (v1 and v2), the agent registered in ERC-8004 (#9887) and the open-source code.");
    for (const html of [line(es), line(en)]) {
      // Two links to the explorer's address pages, one for each version's factory, in that order.
      const addresses = [...html.matchAll(/href="(https:\/\/celo\.blockscout\.com\/address\/[^"]+)"/g)].map((match) => match[1]);
      expect(addresses).toEqual([`https://celo.blockscout.com/address/${FACTORY}`, `https://celo.blockscout.com/address/${FACTORY_V2}`]);
      expect(html).toContain('href="https://celo.blockscout.com"');
    }
  });
});

describe("the portada's steps for the visitor's country", () => {
  it("tells a Mexican visitor to load pesos with Ripio, without USDT", () => {
    expect(messagesFor("es", "MX").home.steps(false).join(" ")).not.toContain("USDT");
  });

  it("tells a Brazilian visitor to load reais with Ripio, without USDT", () => {
    const steps = messagesFor("pt", "BR").home.steps(false).join(" ");
    expect(steps).not.toMatch(/USDT|pesos/);
  });

  it("is told with the dollar only for a country whose currency has one: the flag the portada passes", () => {
    const hasDollar = (m: Messages) => m.country.currency.dollar !== null;
    expect([hasDollar(messagesFor("es", "AR")), hasDollar(messagesFor("en", "AR"))]).toEqual([true, true]);
    expect([hasDollar(messagesFor("es", "MX")), hasDollar(messagesFor("en", "MX"))]).toEqual([false, false]);
    expect(messagesFor("es", "AR").home.steps(hasDollar(messagesFor("es", "AR"))).join(" ")).toContain("USDT");
  });
});

describe("paidRecently: whether the portada shows the live fund", () => {
  it("shows it when someone paid this week or the last", () => {
    expect([paidRecently(5n, 5n), paidRecently(5n, 4n), paidRecently(0n, 0n)]).toEqual([true, true, true]);
  });

  it("hides it two weeks after the last payment, and for a fund nobody paid into", () => {
    expect([paidRecently(5n, 3n), paidRecently(5n, null)]).toEqual([false, false]);
  });
});
