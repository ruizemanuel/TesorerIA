import type { WeekSummaryFacts } from "@tesoreria/agent";
import { type Address, getAddress, pad, toHex } from "viem";
import { describe, expect, it } from "vitest";
import { NBSP } from "../src/lib/format";
import { messagesFor } from "../src/lib/i18n/messages";
import { weekSummaryText } from "../src/lib/week-summaries";
import { WARS } from "./support/fixtures";
import { en, es } from "./support/messages";

const account = (n: number): Address => getAddress(pad(toHex(n), { size: 20 }));
const [EMA, JUAN, PEDRO, ALE, CARO, DANI, FEDE, GABI] = [1, 2, 3, 4, 5, 6, 7, 8].map(account) as [
  Address, Address, Address, Address, Address, Address, Address, Address,
];
const NAMES = new Map<Address, string>([
  [EMA, "Ema"], [JUAN, "Juan"], [PEDRO, "Pedro"], [ALE, "Ale"], [CARO, "Caro"], [DANI, "Dani"], [FEDE, "Fede"], [GABI, "Gabi"],
]);
const LINK = "https://tesoreriaia.vercel.app/f/0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD";
/** The real fund's first week: from Sunday 11/10 at 21:19 to Sunday 18/10, Buenos Aires time. */
const START = 1_791_764_388n;

/** The approved example (spec, 9.4): 6 of 8 paid, Juan and Pedro owe, the pitch paid back and the balls approved. */
function facts(change: Partial<WeekSummaryFacts> = {}): WeekSummaryFacts {
  return {
    week: 0n,
    block: 80_209_800n,
    startsAt: START,
    endsAt: START + 604_800n,
    balance: 80_000n * WARS,
    dues: [EMA, JUAN, PEDRO, ALE, CARO, DANI, FEDE, GABI].map((member) => ({
      member,
      owed: member === JUAN ? 10_000n * WARS : member === PEDRO ? 20_000n * WARS : 0n,
    })),
    duesOfTheWeek: true,
    contributed: 60_000n * WARS,
    reimbursements: [{ member: EMA, amount: 60_000n * WARS }],
    payments: [{ member: ALE, amount: 8_000n * WARS, note: "las pelotas", givenBack: false }],
    joined: [],
    ...change,
  };
}

const text = (f: WeekSummaryFacts, m = es, link: string | null = LINK, names = NAMES) =>
  weekSummaryText(f, { fundName: "Fútbol de los jueves", agreedExpense: "la cancha", names, link }, m);
/** The amounts keep their non-breaking space, as everywhere (formatMoney). */
const $ = (written: string) => written.replaceAll("$ ", `$${NBSP}`).replaceAll("ARS ", `ARS${NBSP}`);

describe("weekSummaryText: the summary that goes to the group (spec, 9.4)", () => {
  it("writes the approved text in Spanish, word for word", () => {
    expect(text(facts())).toBe(
      $(`TesorerIA · Fútbol de los jueves
Resumen de la semana 1 (del 11/10 al 18/10)

En el fondo hay $ 80.000.

Pagaron la cuota 6 de 8. Les faltó pagar:
· Juan, $ 10.000
· Pedro, $ 20.000

Lo que pasó:
· Aportaron $ 60.000 entre todos.
· Le devolví $ 60.000 a Ema por la cancha.
· Se aprobó pagarle $ 8.000 a Ale por las pelotas.

Para aportar: ${LINK}`),
    );
  });

  it("writes it in English, with what the members wrote as they wrote it", () => {
    expect(text(facts(), en)).toBe(
      $(`TesorerIA · Fútbol de los jueves
Week 1 summary (Oct 11 to Oct 18)

The fund holds ARS 80,000.

6 of 8 paid their dues. Left unpaid:
· Juan, ARS 10,000
· Pedro, ARS 20,000

What happened:
· Together you contributed ARS 60,000.
· I paid Ema back ARS 60,000 for “la cancha”.
· Paying Ale ARS 8,000 for “las pelotas” was approved.

To contribute: ${LINK}`),
    );
  });

  it("writes a Colombian week summary in neutral Spanish, with Colombian pesos and Colombia's days", () => {
    const co = messagesFor("es", "CO");
    // A week that ran from 04:00 UTC on 12/10 to 05:30 UTC on 19/10: Bogotá's clock (UTC-5) says 23:00 on the 11th and
    // 00:30 on the 19th, which neither UTC, Buenos Aires or Brasília (12/10 to 19/10) nor Mexico City (11/10 to 18/10) say.
    const colombian = facts({
      startsAt: BigInt(Date.UTC(2026, 9, 12, 4, 0) / 1000),
      endsAt: BigInt(Date.UTC(2026, 9, 19, 5, 30) / 1000),
      balance: 120_000n * WARS,
      dues: facts().dues.map((d) => ({ ...d, owed: d.member === JUAN ? 20_000n * WARS : d.member === PEDRO ? 40_000n * WARS : 0n })),
      contributed: 120_000n * WARS,
      reimbursements: [{ member: EMA, amount: 90_000n * WARS }],
      payments: [{ member: ALE, amount: 16_000n * WARS, note: "las pelotas", givenBack: false }],
    });
    const written = text(colombian, co);
    expect(written).toMatch(/\$\s\d{1,3}\.\d{3}/); // "$ 20.000": Colombia's mark and thousands
    expect(written).not.toMatch(/\bARS\b|\bMXN\b|\bCOP\b|tenés|pagaste vos|Miembro/);
    expect(written).toBe(
      $(`TesorerIA · Fútbol de los jueves
Resumen de la semana 1 (del 11/10 al 19/10)

En el fondo hay $ 120.000.

Pagaron la cuota 6 de 8. Les faltó pagar:
· Juan, $ 20.000
· Pedro, $ 40.000

Lo que pasó:
· Aportaron $ 120.000 entre todos.
· Le devolví $ 90.000 a Ema por la cancha.
· Se aprobó pagarle $ 16.000 a Ale por las pelotas.

Para aportar: ${LINK}`),
    );
    // In English, Colombia's money is COP, with the English separators, and its days are Bogotá's too.
    const writtenEn = text(colombian, messagesFor("en", "CO"));
    expect(writtenEn).toContain("Week 1 summary (Oct 11 to Oct 19)");
    expect(writtenEn).toContain(`The fund holds COP${NBSP}120,000.`);
    expect(writtenEn).not.toMatch(/\bARS\b|\bMXN\b|Miembro/);
  });

  it("writes a Brazilian week summary in Portuguese, with reais and Brasília's days", () => {
    const pt = messagesFor("pt", "BR");
    // The amounts are Brazil's: R$ with its thousands dots, the mark and the number kept together (formatMoney).
    const brazilian = facts({
      balance: 1_200n * WARS,
      dues: facts().dues.map((d) => ({ ...d, owed: d.member === JUAN ? 30n * WARS : d.member === PEDRO ? 60n * WARS : 0n })),
      contributed: 900n * WARS,
      reimbursements: [{ member: EMA, amount: 135n * WARS }],
      payments: [{ member: ALE, amount: 100n * WARS, note: "as bolas", givenBack: false }],
    });
    const written = text(brazilian, pt);
    expect(written).toContain("R$");
    // "$ 1" would be Argentina's mark alone: Brazil's "R$ 1" ends in a "$" too.
    expect(written).not.toMatch(/\bpesos?\b|Miembro|(?<!R)\$\s\d/);
    // The first week ran from Sunday 11/10 at 21:19 in Buenos Aires and in Brasília (00:19 of the 12th in UTC).
    expect(written).toBe(
      `TesorerIA · Fútbol de los jueves
Resumo da semana 1 (de 11/10 a 18/10)

O fundo tem R$${NBSP}1.200.

6 de 8 pagaram a cota. Faltou pagar:
· Juan: R$${NBSP}30
· Pedro: R$${NBSP}60

O que aconteceu:
· O grupo contribuiu com R$${NBSP}900 no total.
· Devolvi R$${NBSP}135 para Ema pela despesa com la cancha.
· Aprovado: pagar R$${NBSP}100 para Ale (as bolas).

Para pagar a cota: ${LINK}`,
    );
  });

  it("writes it in English with Brazil's money, not pesos or Argentina's, and the public view's names as 'Membro N'", () => {
    const en = messagesFor("en", "BR");
    const written = text(facts({ balance: 1_200n * WARS, contributed: 900n * WARS }), en);
    expect(written).toContain(`The fund holds BRL${NBSP}1,200.`);
    expect(written).not.toMatch(/\bpesos?\b|Miembro|ARS/);
    // In the public view the names are the screen's own: Portuguese for the page of Brazil in Portuguese.
    const pt = messagesFor("pt", "BR");
    const names = new Map([...NAMES].map(([member], i) => [member, pt.common.member(i + 1)] as const));
    const publicText = text(facts(), pt, null, names);
    expect(publicText).toContain("Membro 2");
    expect(publicText).not.toMatch(/Miembro/);
    // Nor the link line, which the public view has nobody to send to: the dictionary's own words, so a rename can't
    // make this pass on its own. The same text with a link does have it.
    const linkLine = pt.summary.toContribute("").trim();
    expect(linkLine).toBe("Para pagar a cota:");
    expect(publicText).not.toContain(linkLine);
    expect(text(facts(), pt, LINK, names)).toContain(linkLine);
  });

  it("says a payment that gave a contribution back as one, without its note (spec, 7.3)", () => {
    const back = facts({ payments: [{ member: FEDE, amount: 10_000n * WARS, note: "reintegro por depositar en otro fondo", givenBack: true }] });
    expect(text(back)).toContain($("· Se aprobó devolverle $ 10.000 de su aporte a Fede.\n"));
    expect(text(back, en)).toContain($("· Giving Fede back ARS 10,000 of their contribution was approved.\n"));
  });

  it("says everyone paid instead of the list when nobody owes", () => {
    const allPaid = facts({ dues: facts().dues.map((d) => ({ ...d, owed: 0n })) });
    expect(text(allPaid)).toContain("\n\nTodos pagaron la cuota.\n\nLo que pasó:\n");
    expect(text(allPaid)).not.toContain("Les faltó pagar:");
    expect(text(allPaid, en)).toContain("\n\nEveryone paid their dues.\n\nWhat happened:\n");
  });

  it("keeps a summary written before the weekly dues (14/12/2026) in its own words: what each one owed in total", () => {
    // Those summaries kept the accumulated debt, not what each one left unpaid of the week's fee: they stay as they were.
    const old = facts({ duesOfTheWeek: false });
    expect(text(old)).toContain($("Pagaron la cuota 6 de 8. Deben, en total:\n· Juan, $ 10.000\n· Pedro, $ 20.000\n"));
    expect(text(old)).not.toContain("Les faltó pagar:");
    expect(text(old, en)).toContain($("6 of 8 paid their dues. Still owing, in total:\n· Juan, ARS 10,000\n"));
    expect(text(old, messagesFor("es", "CO"))).toContain("Pagaron la cuota 6 de 8. Deben, en total:\n");
    expect(text(old, messagesFor("pt", "BR"))).toContain("6 de 8 pagaram a cota. Ainda devem, no total:\n");
    // Nobody owing reads the same in both.
    const allPaid = { duesOfTheWeek: false, dues: old.dues.map((d) => ({ ...d, owed: 0n })) };
    expect(text(facts(allPaid))).toBe(text(facts({ ...allPaid, duesOfTheWeek: true })));
  });

  it("says nothing happened in a quiet week, and still lists who owes", () => {
    const quiet = facts({ contributed: 0n, reimbursements: [], payments: [], joined: [] });
    expect(text(quiet)).toContain($("· Pedro, $ 20.000\n\nNo hubo movimientos.\n\nPara aportar:"));
    expect(text(quiet)).not.toContain("Lo que pasó:");
    expect(text(quiet, en)).toContain($("· Pedro, ARS 20,000\n\nNo activity this week.\n\nTo contribute:"));
  });

  it("says who joined, with the movements' own sentence", () => {
    const lucas = account(9);
    const names = new Map([...NAMES, [lucas, "Lucas"]]);
    const joined = facts({ joined: [lucas] });
    expect(text(joined, es, LINK, names)).toContain("\n· Se sumó Lucas al fondo.\n");
    expect(text(joined, en, LINK, names)).toContain("\n· Lucas joined the fund.\n");
  });

  it("says 'una cuenta nueva' for a new member the fund has no name for, as the movements do (PF8)", () => {
    // Movimientos writes a MemberAdded with no known name as "una cuenta nueva" (timeline.ts), not as "alguien".
    const joined = facts({ joined: [account(9)] });
    expect(text(joined)).toContain("\n· Se sumó una cuenta nueva al fondo.\n");
    expect(text(joined, en)).toContain("\n· A new account joined the fund.\n");
  });

  it("says 'Alguien' for an account the fund has no name for, capitalized where it starts the line", () => {
    const names = new Map([...NAMES].filter(([member]) => member !== JUAN));
    expect(text(facts(), es, LINK, names)).toContain($("\n· Alguien, $ 10.000\n"));
    expect(text(facts(), en, LINK, names)).toContain($("\n· Someone, ARS 10,000\n"));
  });

  it("leaves the link out where there's nobody to send it to (the public view)", () => {
    expect(text(facts(), es, null).endsWith("las pelotas.")).toBe(true);
    expect(text(facts(), es, null)).not.toContain("Para aportar");
  });

  it("counts the weeks from 1, as people do", () => {
    expect(text(facts({ week: 2n, startsAt: START + 2n * 604_800n, endsAt: START + 3n * 604_800n }))).toContain("Resumen de la semana 3 (del 25/10 al 1/11)");
  });
});
