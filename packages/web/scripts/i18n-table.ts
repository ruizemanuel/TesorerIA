// packages/web/scripts/i18n-table.ts
// Writes i18n-table.html: every sentence of the web in Rioplatense Spanish, in neutral Spanish, in English, in
// Brazilian Portuguese and in Brazil's English, side by side, for a person to read through before a push (spec, 9.3).
// Not committed.
//
// A sentence with values is a function, so each one has realistic arguments in ARGS below, in its own parameter
// order and type, written in each column's format (the same name, the same amount). The Rioplatense and the English
// columns speak for Argentina, the neutral one for Mexico (it serves Colombia as well, which only the table of formats
// shows) and the last two for Brazil, so a country's words (its bank account, its token, its clock) come from the
// column's country. A function with a branch (plural, optional note) has a case per branch. The script fails if a
// function has no entry, if an entry has the wrong number of arguments, or if any cell comes out with "undefined",
// "NaN", "[object" or "function" in it, so a change to the dictionaries can't leave the table silently wrong.
import { writeFileSync } from "node:fs";
import { createElement, Fragment, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FEE_BPS } from "@tesoreria/agent";
import { type CountryWords, type Speech, wordsOf } from "../src/lib/countries";
import { amountExamples, formatDay, formatMoney, formatPercent, formatUsdt, formatWhen, intlLocale, USDT_UNIT, WARS_UNIT } from "../src/lib/format";
import type { Locale } from "../src/lib/i18n/locales";
import { type Messages, messagesFor } from "../src/lib/i18n/messages";

const CENT = WARS_UNIT / 100n;
const BROKEN = /undefined|NaN|\[object|function/;

/** What an example is made of, in one column: its dictionary and country, and the names and amounts the examples share. */
interface Kit {
  m: Messages;
  /** The country's words in the column's language: its bank account, its token, its clock. */
  words: CountryWords;
  /** The amount in pesos, as the screen writes it ("$ 10.000", "$10,000", "ARS 10,000"). */
  pesos(amount: number): string;
  usdt(amount: number): string;
  /** A part that stands out on screen: the dictionary takes it as a ReactNode. */
  bold(text: string): ReactElement;
  /** A link on screen. */
  link(text: string): ReactElement;
  /** What the creator wrote, as the form starts with it: the fund's name, the agreed expense, a note. */
  fund: string;
  expense: string;
  note: string;
}

/** The note a member wrote, in each language a column is in: a column in another one fails the script. */
const NOTES: Partial<Record<Locale, string>> = { es: "la pelota nueva", pt: "a bola nova", en: "the new ball" };

function kitFor(m: Messages): Kit {
  const note = NOTES[m.locale];
  if (note === undefined) throw new Error(`There's no example note in ${m.locale}`);
  return {
    m,
    words: wordsOf(m),
    pesos: (amount) => formatMoney(BigInt(Math.round(amount * 100)) * CENT, m),
    usdt: (amount) => formatUsdt(BigInt(Math.round(amount * 1_000_000)), m),
    bold: (text) => createElement("b", null, text),
    link: (text) => createElement("u", null, text),
    fund: m.create.defaults.fundNamePlaceholder,
    expense: m.create.defaults.agreedExpense,
    note,
  };
}

/** The five columns: Rioplatense with Argentina, neutral with Mexico, English with Argentina, and Brazil's two. */
const COLUMNS = [
  { name: "rioplatense", kit: kitFor(messagesFor("es", "AR")) },
  { name: "neutro", kit: kitFor(messagesFor("es", "MX")) },
  { name: "inglés", kit: kitFor(messagesFor("en", "AR")) },
  { name: "portugués", kit: kitFor(messagesFor("pt", "BR")) },
  { name: "inglés (Brasil)", kit: kitFor(messagesFor("en", "BR")) },
];

interface Case {
  /** Which branch this is, when a function has more than one. */
  when?: string;
  args: unknown[];
}
const call = (...args: unknown[]): Case => ({ args });
const when = (label: string, ...args: unknown[]): Case => ({ when: label, args });

/** A Thursday, 10:15 in Buenos Aires (7:15 in Mexico City). */
const NOW = new Date("2026-10-15T13:15:00Z");
const NAME = "Ana";
const OTHER = "Beto";
const THIRD = "Caro";
/** Someone who asked to join a live fund. */
const NEWCOMER = "Lucas";
const INVITATION_URL = "https://tesoreria.example/invitacion/k3x9";
const FUND_URL = "https://tesoreria.example/f/0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD";

/** Realistic arguments for every function of the dictionaries, by its path. */
const ARGS: Record<string, (k: Kit) => Case[]> = {
  "meta.publicDescription": ({ fund }) => [call(fund)],
  "meta.invitationTitle": ({ fund }) => [call(fund)],
  "common.member": () => [call(3)],
  "errors.amountFormat": ({ m }) => [call(...amountExamples(m.country.defaults.weeklyFee, m))],
  "errors.amountTooBig": ({ pesos }) => [call(pesos(1_000_000_000_000))],
  "checks.feeTooBig": ({ pesos }) => [call(pesos(1_000_000_000_000))],
  "checks.capTooBig": ({ pesos }) => [call(pesos(1_000_000_000_000))],
  "checks.capAboveFundCap": ({ pesos }) => [call(pesos(450_000))],
  "checks.feeUnreadable": ({ m }) => [call(...amountExamples(m.country.defaults.weeklyFee, m))],
  "checks.capUnreadable": ({ m }) => [call(...amountExamples(m.country.defaults.weeklyCap, m))],
  "funds.accountCap": () => [call(3)],
  "funds.tooManyMembers": () => [call(10, 11)],
  "funds.votesRange": () => [call(8)],
  "funds.votesLocked": () => [call(5)],
  "expenses.amountTooBig": ({ pesos }) => [call(pesos(1_000_000_000_000))],
  "expenses.noteTooLong": () => [call(140)],
  "home.live": ({ bold, fund }) => [call(bold(fund))],
  "home.steps": () => [when("with a dollar", true), when("without a dollar", false)],
  "home.rules.alone": ({ bold, pesos, expense }) => [call(expense, bold(pesos(60_000)))],
  "home.rules.vote": ({ fund }) => [call(fund, 5, 8)],
  "home.rules.money": ({ m, link }) => [call(link(m.home.rules.contractLink))],
  "home.judges": ({ m, link }) => [
    call(link(m.home.judgesLinks.celo), m.home.judgesLinks.contracts(link("v1"), link("v2")), link(m.home.judgesLinks.agent), link(m.home.judgesLinks.code)),
  ],
  "home.judgesLinks.contracts": ({ link }) => [call(link("v1"), link("v2"))],
  "login.firstTime": ({ m, link }) => [call(link(m.login.createLink))],
  "deploy.waitingForCreator": () => [call(NAME)],
  "deploy.votesOption": () => [call(5, 8)],
  "deploy.feeNote": ({ m }) => [call(formatPercent(FEE_BPS, m))],
  "share.whatsApp": ({ fund }) => [call(fund, INVITATION_URL)],
  "summary.heading": ({ m }) => [
    call(1, formatDay(new Date("2026-10-12T00:19:48Z"), m), formatDay(new Date("2026-10-19T00:19:48Z"), m)),
  ],
  "summary.balance": ({ pesos }) => [call(pesos(80_000))],
  "summary.paid": () => [call(6, 8)],
  "summary.paidInTotal": () => [call(6, 8)],
  "summary.owes": ({ m, pesos }) => [call(OTHER, pesos(10_000)), when("an account with no name", m.timeline.someone, pesos(10_000))],
  "summary.contributed": ({ pesos }) => [call(pesos(60_000))],
  "summary.approvedPayment": ({ m, pesos, note }) => [call(m.timeline.proposal.pay(pesos(8_000), THIRD, note))],
  "summary.toContribute": () => [call(FUND_URL)],
  "invitation.title": ({ fund }) => [call(NAME, createElement("i", null, fund))],
  "invitation.rules": ({ bold, pesos, expense }) => [call(bold(pesos(10_000)), bold(pesos(60_000)), expense)],
  "invitation.feeNote": ({ m }) => [call(formatPercent(FEE_BPS, m))],
  "invitation.alreadyJoined": () => [call(`${NAME}, ${OTHER}, ${THIRD}`)],
  "invitation.proposed": ({ m }) => [call(NAME, 1, 2), when("an account with no name", m.timeline.someone, 1, 2)],
  "timeline.contributed": ({ m, pesos }) => [call(NAME, pesos(10_000)), when("an account with no name", m.timeline.someone, pesos(10_000))],
  "timeline.converted": ({ pesos, usdt }) => [call(usdt(10), pesos(16_000))],
  "timeline.convertedLess": ({ pesos, usdt }) => [
    when("one member's", usdt(10), pesos(16_050), pesos(1.95), NAME),
    when("several members'", usdt(10), pesos(16_050), pesos(1.95), null),
  ],
  "timeline.convertedMore": ({ pesos, usdt }) => [
    when("one member's", usdt(10), pesos(16_050), pesos(4.41), NAME),
    when("several members'", usdt(10), pesos(16_050), pesos(4.41), null),
  ],
  "timeline.convertedFor": ({ m, pesos, usdt }) => [call(usdt(6.3), pesos(8_012.34), NAME), when("an account with no name", usdt(6.3), pesos(8_012.34), m.timeline.someone)],
  "timeline.feePaid": ({ pesos, m }) => [call(pesos(200.05), formatPercent(FEE_BPS, m))],
  "timeline.feePaidDetail": ({ m }) => [call(formatPercent(FEE_BPS, m))],
  "timeline.reimbursed": ({ pesos, expense }) => [call(pesos(45_000), NAME, expense)],
  "timeline.reimbursedLeftThisWeek": ({ pesos }) => [call(pesos(15_000))],
  "timeline.reimbursedLeftThatWeek": ({ pesos }) => [call(pesos(15_000))],
  "timeline.reimbursedDetail": ({ expense, pesos }) => [call(expense, pesos(60_000))],
  "timeline.proposal.byAgent": ({ m, pesos, note }) => [call(m.timeline.proposal.pay(pesos(3_000), THIRD, note))],
  "timeline.proposal.byMember": ({ m }) => [
    call(OTHER, m.timeline.proposal.removeMember(THIRD)),
    when("an account with no name", m.timeline.someone, m.timeline.proposal.removeMember(THIRD)),
  ],
  "timeline.proposal.agentDetail": () => [call(5)],
  "timeline.proposal.pay": ({ pesos, note }) => [when("with a note", pesos(3_000), THIRD, note), when("without a note", pesos(3_000), THIRD, "")],
  "timeline.proposal.addMember": ({ m }) => [call(NEWCOMER), when("an account with no name", m.timeline.newAccount)],
  "timeline.proposal.removeMember": () => [call(THIRD)],
  "timeline.proposal.replaceMember": () => [call(THIRD)],
  "timeline.proposal.setWeeklyCap": ({ expense, pesos }) => [call(expense, pesos(80_000))],
  "timeline.proposal.setVotesRequired": ({ expense }) => [call(5, expense)],
  "timeline.proposal.giveBack": ({ m, pesos }) => [
    when("with a note", pesos(10_000), THIRD, m.expense.giveBackNotePlaceholder),
    when("without a note", pesos(10_000), THIRD, ""),
  ],
  "timeline.proposal.short": ({ pesos }) => [call(pesos(3_000))],
  "timeline.proposal.votes": () => [call(3, 5)],
  "timeline.paid": ({ pesos }) => [call(pesos(3_000), NAME)],
  "timeline.givenBack": ({ pesos }) => [call(pesos(10_000), THIRD)],
  "timeline.memberAdded": () => [call(THIRD)],
  "timeline.joinRequest": () => [call(NEWCOMER)],
  "timeline.joinRequestExpired": () => [call(NEWCOMER)],
  "timeline.joinRequestSameName": () => [call(NEWCOMER)],
  "timeline.weekClosed": () => [call(3)],
  "timeline.memberRemoved": ({ m }) => [call(THIRD), when("an account with no name", m.timeline.someone)],
  "timeline.memberReplaced": ({ m }) => [call(THIRD), when("an account with no name", m.timeline.someone)],
  "timeline.weeklyCapChanged": ({ expense, pesos }) => [call(expense, pesos(80_000))],
  "timeline.votesRequiredChanged": ({ expense }) => [call(5, expense)],
  "timeline.hold": ({ m, usdt }) => [call(usdt(10), m.timeline.holdWhy["price-reference"])],
  "timeline.expense.what": ({ pesos, note }) => [
    when("with a note", pesos(45_000), NAME, note),
    when("without a note", pesos(45_000), NAME, ""),
  ],
  "timeline.expense.looking": ({ m, pesos, note }) => [call(m.timeline.expense.what(pesos(45_000), NAME, note))],
  "timeline.expense.waiting": ({ m, pesos, note }) => [call(m.timeline.expense.what(pesos(45_000), NAME, note))],
  "timeline.expense.blocked": ({ m, pesos, note }) => [call(m.timeline.expense.what(pesos(45_000), NAME, note))],
  "timeline.expense.rejected": ({ m, pesos, note }) => [call(m.timeline.expense.what(pesos(45_000), NAME, note))],
  "timeline.expense.quota": ({ m, pesos, note }) => [call(m.timeline.expense.what(pesos(45_000), NAME, note))],
  "timeline.onItsWay.contribution": ({ pesos }) => [call(pesos(10_000))],
  "fund.owe": ({ bold, pesos }) => [call(bold(pesos(10_000)))],
  "fund.upToDateAhead": ({ bold, pesos }) => [call(bold(pesos(20_000)))],
  "fund.share": ({ bold, pesos }) => [call(bold(pesos(8_000)))],
  "fund.inYourAccount": ({ m, bold, pesos, usdt }) => [call(createElement(Fragment, null, bold(pesos(1_016.1)), ` ${m.fund.and} `, bold(usdt(5))))],
  "week.dues": ({ pesos }) => [call(pesos(10_000))],
  "week.owes": ({ pesos }) => [call(pesos(10_000))],
  "rules.text": ({ bold, pesos, expense }) => [call(bold(pesos(60_000)), expense, bold(pesos(45_000)), 5, 8)],
  "rules.fee": ({ m }) => [call(formatPercent(FEE_BPS, m))],
  "account.youHave": ({ bold, pesos }) => [call(bold(pesos(1_016.1)))],
  "account.loggedInAs": () => [call(NAME)],
  "account.holds": ({ bold, pesos }) => [call(bold(pesos(1_016.1)))],
  "account.holdsAnd": ({ bold, pesos, usdt }) => [call(bold(pesos(1_016.1)), bold(usdt(5)))],
  "account.inviteHow": ({ fund }) => [call(fund)],
  "contribute.sendAtLeast": ({ bold, pesos, usdt }) => [call(bold(usdt(6.26)), bold(pesos(10_000)))],
  "contribute.sendAtLeastMore": ({ bold, pesos, usdt }) => [call(bold(usdt(2.5)), bold(pesos(10_000)))],
  "contribute.binanceMinimum": ({ bold, usdt }) => [call(bold(usdt(5)))],
  "contribute.binanceMinimumLeftover": ({ bold, usdt }) => [call(bold(usdt(5)))],
  "contribute.capReachedNotice": ({ bold, pesos }) => [call(bold(pesos(450_000)))],
  "contribute.submit": ({ pesos }) => [call(pesos(10_000))],
  "contribute.accountHolds": ({ pesos }) => [call(pesos(1_016.1))],
  "contribute.capReached": ({ pesos }) => [call(pesos(450_000))],
  "contribute.roomLeft": ({ pesos }) => [call(pesos(10_000), pesos(450_000))],
  "contribute.covers": ({ pesos }) => [call(pesos(10_000))],
  "contribute.worth": ({ pesos }) => [call(pesos(16_000))],
  "contribute.youHold": ({ bold, usdt }) => [call(bold(usdt(6.18)))],
  "contribute.feeNote": ({ m }) => [call(formatPercent(FEE_BPS, m))],
  "contribute.ripioWithdraw": ({ words }) => [call(words.token)],
  "contribute.rampOnly": ({ words }) => [call(words.token)],
  "expense.agreed": ({ expense }) => [call(expense)],
  "expense.twin": ({ bold, pesos }) => [call(bold(pesos(45_000)))],
  "expense.giveBackMax": ({ pesos }) => [call(pesos(10_000))],
  "expense.proposalsLeft": () => [when("several left", 3), when("one left", 1)],
  "cashOut.passed": ({ bold, pesos }) => [when("with Ripio's app", bold(pesos(45_000)), true), when("without Ripio's app", bold(pesos(45_000)), false)],
  "cashOut.sellIntro": ({ words }) => [call(words.bankAccount)],
  "cashOut.depositInstructions": ({ words }) => [call(words.token)],
  "cashOut.submitAmount": ({ pesos }) => [call(pesos(45_000))],
  "cashOut.accountHolds": ({ pesos }) => [call(pesos(45_000))],
  "chat.longMessage": () => [call(500)],
  "chat.remaining": () => [when("several left", 3), when("one left", 1)],
  "chat.greeting": () => [call(NAME)],
  "chat.count": () => [call(420, 500)],
  "chat.card.agreedNext": ({ pesos }) => [call(pesos(15_000))],
  "chat.card.otherNext": () => [call(5, 8)],
  "chat.brief.reason": ({ m }) => [call(m.timeline.proposal.agentDetail(5))],
  "chat.brief.now": ({ m }) => [
    call(
      new Intl.DateTimeFormat(intlLocale(m), {
        timeZone: m.country.timeZone,
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(NOW),
      "3",
      wordsOf(m).timeName,
    ),
  ],
  "chat.brief.fund": ({ fund, pesos }) => [call(fund, pesos(80_000))],
  "chat.brief.rules": ({ pesos, expense }) => [call(pesos(10_000), pesos(60_000), expense, pesos(45_000), pesos(15_000), 5, 8)],
  "chat.brief.fee": ({ m }) => [call(formatPercent(FEE_BPS, m))],
  "chat.brief.speaking": () => [call(NAME)],
  "chat.brief.owe": ({ pesos }) => [call(pesos(10_000))],
  "chat.brief.upToDateAhead": ({ pesos }) => [call(pesos(20_000))],
  "chat.brief.situation": ({ m, pesos }) => [
    when("owing", m.chat.brief.owe(pesos(10_000)), pesos(8_000)),
    when("ahead", m.chat.brief.upToDateAhead(pesos(20_000)), pesos(8_000)),
    when("up to date", m.chat.brief.upToDate, pesos(8_000)),
  ],
  "chat.brief.movementsCut": () => [call(50, 85)],
};

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/**
 * A plain string is escaped; what a function returned as React is rendered, and goes in as the HTML it is; a list, line
 * by line.
 */
function html(value: unknown, where: string): string {
  if (Array.isArray(value)) return value.map((line) => html(line, where)).join("<br>");
  const text = isValidElement(value) ? renderToStaticMarkup(value) : typeof value === "string" ? escape(value) : null;
  if (text === null) throw new Error(`${where}: not a sentence: ${String(value)}`);
  if (BROKEN.test(text)) throw new Error(`${where}: broken cell: ${text}`);
  return text;
}

const used = new Set<string>();

const row = (label: string, cells: string[]) => `<tr><td>${label}</td>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;

/** The rows of one path of the dictionaries, `values` its value in each column, in COLUMNS's order. */
function said(values: unknown[], path: string): string[] {
  if (values.every((value) => typeof value === "function")) {
    const entry = ARGS[path];
    if (entry === undefined) throw new Error(`${path}: no example arguments in scripts/i18n-table.ts`);
    used.add(path);
    const cases = COLUMNS.map(({ kit }) => entry(kit));
    const [first] = cases as [Case[]];
    if (first.length === 0 || cases.some((list) => list.length !== first.length)) throw new Error(`${path}: every column needs the same cases`);
    return first.map((firstCase, i) => {
      const label = firstCase.when === undefined ? path : `${path} (${firstCase.when})`;
      const cells = values.map((value, column) => {
        const fn = value as (...args: unknown[]) => unknown;
        const { args } = (cases[column] as Case[])[i] as Case;
        if (fn.length !== args.length) throw new Error(`${path}: takes ${fn.length} arguments, the example has ${args.length}`);
        return html(fn(...args), `${label} (${COLUMNS[column]?.name})`);
      });
      return row(label, cells);
    });
  }
  if (values.every((value) => Array.isArray(value) || typeof value === "string")) {
    return [row(path, values.map((value, column) => html(value, `${path} (${COLUMNS[column]?.name})`)))];
  }
  if (values.every((value) => typeof value === "object" && value !== null)) {
    return Object.keys(values[0] as object).flatMap((key) => {
      // `m` carries its language and its country next to the sentences: neither is one.
      if (path === "" && (key === "locale" || key === "country")) return [];
      return said(
        values.map((value) => (value as Record<string, unknown>)[key]),
        path === "" ? key : `${path}.${key}`,
      );
    });
  }
  throw new Error(`${path}: the dictionaries don't have the same shape`);
}

const sentences = said(
  COLUMNS.map(({ kit }) => kit.m),
  "",
);
const stale = Object.keys(ARGS).filter((path) => !used.has(path));
if (stale.length > 0) throw new Error(`Example arguments for functions that aren't in the dictionaries: ${stale.join(", ")}`);

/** The formats, from the functions the screens use, in each language of each country. */
const SPEECHES: Array<[name: string, speech: Speech]> = [
  ["Argentina, castellano", messagesFor("es", "AR")],
  ["Argentina, inglés", messagesFor("en", "AR")],
  ["México, castellano", messagesFor("es", "MX")],
  ["México, inglés", messagesFor("en", "MX")],
  ["Brasil, portugués", messagesFor("pt", "BR")],
  ["Brasil, inglés", messagesFor("en", "BR")],
  ["Colombia, castellano", messagesFor("es", "CO")],
  ["Colombia, inglés", messagesFor("en", "CO")],
];
const FORMATS: Array<[label: string, write: (speech: Speech) => string]> = [
  ["formatMoney, whole", (s) => formatMoney(10_000n * WARS_UNIT, s)],
  ["formatMoney, with cents", (s) => formatMoney(1_605_037n * CENT, s)],
  ["formatMoney, millions", (s) => formatMoney(1_234_567n * WARS_UNIT, s)],
  ["formatUsdt, whole", (s) => formatUsdt(10n * USDT_UNIT, s)],
  ["formatUsdt, with decimals", (s) => formatUsdt(10_500_000n, s)],
  ["formatWhen, today", (s) => formatWhen(new Date("2026-10-15T13:15:00Z"), NOW, s)],
  ["formatWhen, yesterday", (s) => formatWhen(new Date("2026-10-14T21:02:00Z"), NOW, s)],
  ["formatWhen, this week", (s) => formatWhen(new Date("2026-10-12T12:00:00Z"), NOW, s)],
  ["formatWhen, older", (s) => formatWhen(new Date("2026-10-03T12:00:00Z"), NOW, s)],
  ["formatPercent, the fee", (s) => formatPercent(FEE_BPS, s)],
];
const formats = FORMATS.map(([label, write]) =>
  row(
    label,
    SPEECHES.map(([name, speech]) => html(write(speech), `${label} (${name})`)),
  ),
);

const head = (first: string, names: string[]) => `<tr><th>${first}</th>${names.map((name) => `<th>${name}</th>`).join("")}</tr>`;
const page = `<!doctype html><meta charset="utf-8"><title>TesorerIA: rioplatense | neutro | inglés | portugués | inglés (Brasil)</title>
<style>body{font:15px system-ui;margin:24px}table{border-collapse:collapse;margin-bottom:32px}td{border:1px solid #ccc;padding:6px 8px;vertical-align:top;white-space:pre-wrap}td:first-child{color:#777;font:12px monospace}th{text-align:left;padding:6px 8px}</style>
<p>Los nombres, los montos y los gastos son ejemplos (cada columna los escribe a su manera). La columna rioplatense y la inglesa hablan por un fondo de Argentina; la neutra, por uno de México, con sus palabras (la CLABE, wMXN, la hora de Ciudad de México) y sus montos, y sirve igual para Colombia, con sus propias palabras (la cuenta bancaria o llave Bre-B, wCOP, la hora de Colombia); los formatos de Colombia están en la tabla de Formatos; la portuguesa y la inglesa de Brasil, por uno de Brasil, con las suyas (la chave Pix, wBRL, el horario de Brasilia). En negrita, lo que resalta en pantalla. Las frases con variantes (plural, con o sin nota, con o sin la app de Ripio o un dólar) tienen una fila por variante.</p>
<h2>Formatos</h2>
<table>${head("formato", SPEECHES.map(([name]) => name))}${formats.join("\n")}</table>
<h2>Frases</h2>
<table>${head("clave", COLUMNS.map(({ name }) => name))}${sentences.join("\n")}</table>`;
writeFileSync(new URL("../i18n-table.html", import.meta.url), page);
console.log(`i18n-table.html written: ${sentences.length} sentences, ${formats.length} formats`);
