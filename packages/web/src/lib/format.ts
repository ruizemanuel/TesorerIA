import { type Country, type MoneyStyle, type Speech, languagesOf, wordsOf } from "./countries";
import { type Locale, sideOf } from "./i18n/locales";

export const NBSP = "\u00A0";
export const WARS_UNIT = 10n ** 18n;
export const USDT_UNIT = 10n ** 6n;
export const MAX_PESOS = 1_000_000_000_000n * WARS_UNIT;
const CENT = 10n ** 16n;
/** Less than half a cent of wARS: it shows as nothing, and there's nothing in it to pass to pesos. */
export const WARS_SPECK = CENT / 2n;
/** Less than half a cent of USDT, which shows as nothing too. */
export const USDT_SPECK = 5_000n;

const DAYS: Record<Locale, { today: string; yesterday: string }> = {
  es: { today: "Hoy", yesterday: "Ayer" },
  pt: { today: "Hoje", yesterday: "Ontem" },
  en: { today: "Today", yesterday: "Yesterday" },
};

function styleOf({ locale, country }: Speech): MoneyStyle {
  return country.money[sideOf(locale)];
}

export function intlLocale({ locale, country }: Speech): string {
  return country.intl[sideOf(locale)];
}

function thousands(digits: string, separator: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

function written(units: bigint, prefix: string, style: MoneyStyle): string {
  const negative = units < 0n;
  const cents = ((negative ? -units : units) + CENT / 2n) / CENT;
  const rest = cents % 100n;
  const whole = thousands((cents / 100n).toString(), style.thousands);
  const text = `${prefix}${whole}${rest === 0n ? "" : `${style.decimal}${rest.toString().padStart(2, "0")}`}`;
  return negative ? `-${text}` : text;
}

export function formatMoney(units: bigint, speech: Speech): string {
  const style = styleOf(speech);
  return written(units, `${style.mark}${style.space ? NBSP : ""}`, style);
}

export function formatAmount(units: bigint, speech: Speech): string {
  return written(units, "", styleOf(speech));
}

export function amountExamples(units: bigint, speech: Speech): [whole: string, cents: string] {
  return [formatAmount(units, speech), formatAmount(units + 50n * CENT, speech)];
}

/**
 * The code of `of`'s currency, then the amount with the screen's separators ("ARS 16,050.37" on a screen of Mexico),
 * so it reads neither as the screen's own pesos nor backwards.
 */
export function formatForeignMoney(units: bigint, of: Country, speech: Speech): string {
  return written(units, `${of.words[sideOf(speech.locale)].code}${NBSP}`, styleOf(speech));
}

export function moneyFor(fund: Country, speech: Speech): (units: bigint) => string {
  return fund.code === speech.country.code ? (units) => formatMoney(units, speech) : (units) => formatForeignMoney(units, fund, speech);
}

/**
 * What's missing, said so it's enough: formatMoney rounds to the nearest, so a shortfall of a fraction of a centavo
 * would read "$ 0".
 */
export function upToCentavo(units: bigint): bigint {
  return ((units + CENT - 1n) / CENT) * CENT;
}

/** A most said so that typing it never asks for more than there is. */
export function downToCentavo(units: bigint): bigint {
  return (units / CENT) * CENT;
}

export function formatPercent(bps: number, speech: Speech): string {
  const style = styleOf(speech);
  const rest = bps % 100;
  const decimals = rest === 0 ? "" : `${style.decimal}${rest.toString().padStart(2, "0").replace(/0$/, "")}`;
  return `${Math.floor(bps / 100)}${decimals}${style.percentSpace ? NBSP : ""}%`;
}

export function formatUsdt(units: bigint, speech: Speech): string {
  return `${formatUsdtAmount(units, speech)}${NBSP}USDT`;
}

export function formatUsdtAmount(units: bigint, speech: Speech): string {
  const style = styleOf(speech);
  const cents = (units + 5_000n) / 10_000n;
  const rest = cents % 100n;
  const decimals = rest === 0n ? "" : `${style.decimal}${rest.toString().padStart(2, "0").replace(/0$/, "")}`;
  return `${thousands((cents / 100n).toString(), style.thousands)}${decimals}`;
}

export function heldAmounts({ currency, dollar }: { currency: bigint; dollar: bigint }, speech: Speech): string[] {
  const amounts: string[] = [];
  if (currency >= WARS_SPECK) amounts.push(formatMoney(currency, speech));
  if (dollar >= USDT_SPECK) amounts.push(formatUsdt(dollar, speech));
  return amounts;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function amountShape({ thousands, decimal }: MoneyStyle): RegExp {
  return new RegExp(`^([1-9]\\d{0,2}(?:${escaped(thousands)}\\d{3})+|\\d+)(?:${escaped(decimal)}(\\d{1,2}))?$`);
}

/**
 * A separator that can't be what the screen says it is ("10.5" in Argentine Spanish, "10.000" in English or in Mexico)
 * is refused instead of guessed. The screen's own mark or the currency's code may come along, so an amount copied out
 * of the app reads back.
 */
export function parseMoney(input: string, speech: Speech): bigint | null {
  const style = styleOf(speech);
  const marks = [...new Set([style.mark, wordsOf(speech).code])].map(escaped);
  // `\s` takes the no-break space too, so "$ 45.000" copied out of the app's own screens reads back.
  const text = input.replace(/\s/g, "").replace(new RegExp(`^(?:${marks.join("|")})`, "i"), "");
  const match = amountShape(style).exec(text);
  if (match === null) return null;
  const whole = (match[1] ?? "").replace(/\D/g, "");
  const decimals = (match[2] ?? "").padEnd(2, "0");
  const units = BigInt(whole) * WARS_UNIT + BigInt(decimals) * CENT;
  return units > 0n ? units : null;
}

/**
 * The model writes as the page does, but a page can change language mid-conversation. Within one country no text
 * reads as two different amounts, so trying both is safe; a person's typing is read only in their page's language.
 */
export function parseMoneyInChat(text: string, country: Country): bigint | null {
  for (const locale of languagesOf(country)) {
    const units = parseMoney(text, { locale, country });
    if (units !== null) return units;
  }
  return null;
}

export function parseUsdt(input: string, speech: Speech): bigint | null {
  const asMoney = parseMoney(input.replace(/\s*USDT\s*$/i, ""), speech);
  return asMoney === null ? null : asMoney / 10n ** 12n;
}

function parts(date: Date, options: Intl.DateTimeFormatOptions, speech: Speech): Record<string, string> {
  const formatted = new Intl.DateTimeFormat(intlLocale(speech), { timeZone: speech.country.timeZone, ...options }).formatToParts(date);
  return Object.fromEntries(formatted.map((part) => [part.type, part.value]));
}

function dayNumber(date: Date, speech: Speech): number {
  const { year, month, day } = parts(date, { year: "numeric", month: "numeric", day: "numeric" }, speech);
  return Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000;
}

export function formatWhen(date: Date, now: Date, speech: Speech): string {
  const days = DAYS[speech.locale];
  const { hour, minute } = parts(date, { hour: "numeric", minute: "2-digit", hourCycle: "h23" }, speech);
  const hours = String(Number(hour));
  const time = `${speech.country.twoDigitHour[sideOf(speech.locale)] ? hours.padStart(2, "0") : hours}:${minute}`;
  const daysAgo = dayNumber(now, speech) - dayNumber(date, speech);
  if (daysAgo === 0) return `${days.today}, ${time}`;
  if (daysAgo === 1) return `${days.yesterday}, ${time}`;
  if (daysAgo > 1 && daysAgo < 7) {
    const { weekday = "" } = parts(date, { weekday: "long" }, speech);
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${time}`;
  }
  return formatDay(date, speech);
}

/** "Oct 11" in English, since "11/10" reads differently in England and in the US. */
export function formatDay(date: Date, speech: Speech): string {
  if (speech.locale === "en") {
    const { day, month } = parts(date, { day: "numeric", month: "short" }, speech);
    return `${month} ${day}`;
  }
  const { day, month } = parts(date, { day: "numeric", month: "numeric" }, speech);
  return `${day}/${month}`;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length > 1 ? `${words[0]![0]}${words[1]![0]}` : words[0]!.slice(0, 2);
  return letters.toUpperCase();
}
