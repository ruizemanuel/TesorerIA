import { CURRENCIES, type Currency, WARS, currencyOf } from "@tesoreria/agent";
import { type Address, isAddressEqual } from "viem";
import { type Locale, type OwnLanguage, type Side, sideOf } from "./i18n/locales";

/** The countries the web has a table for. Which ones it offers is another matter: see offeredCountries. */
export type CountryCode = "AR" | "MX" | "BR" | "CO";
export const COUNTRY_CODES: readonly CountryCode[] = ["AR", "MX", "BR", "CO"];
export const DEFAULT_COUNTRY: CountryCode = "AR";

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === "string" && (COUNTRY_CODES as readonly string[]).includes(value);
}

/**
 * The header the browser sends our routes with the country of the page that asked (lib/client/api.ts): a route that
 * knows no fund of its own answers in that country's language, so a Mexican fund's page never reads Rioplatense from
 * one, whatever the IP (spec, 6).
 */
export const PAGE_COUNTRY_HEADER = "x-page-country";

/**
 * How a language writes numbers in a country: an amount in its currency ("$ 87.500,50" in Argentina, "$87,500.50" in
 * Mexico), and a percentage, with the same decimal separator and, if `percentSpace`, a space that doesn't break before
 * the sign ("0,25 %" in Argentina, "0.25%" in Mexico, as Intl writes es-MX).
 */
export type MoneyStyle = { mark: string; space: boolean; thousands: "." | ","; decimal: "," | "."; percentSpace: boolean };

/** The words a screen says for a country, in one of its two languages. */
export type CountryWords = {
  /** The ISO code of the currency. */
  code: string;
  /** The currency's token. */
  token: string;
  /** What a bank account is called there. */
  bankAccount: string;
  /** What the country's clock is called. */
  timeName: string;
};

export type Country = {
  code: CountryCode;
  /** The agent's entry for the country's currency. */
  currency: Currency;
  /** The country's own language, as a browser asks for it: a page of the country speaks it and English (languagesOf). */
  language: OwnLanguage;
  /**
   * The dictionary of that language: Rioplatense Spanish (voseo), the neutral one the rest of Latin America reads, or
   * Brazilian Portuguese (você).
   */
  dictionary: "rioplatense" | "neutral" | "portuguese";
  timeZone: string;
  // From here on, by side (sideOf): `own` in the country's own language, `en` in English.
  /** The tag `Intl` knows each language by in this country. */
  intl: Record<Side, string>;
  /** Whether each language writes a time's hour with two digits in this country: "09:00" in Brazil's Portuguese, "9:00" elsewhere. */
  twoDigitHour: Record<Side, boolean>;
  /** The `lang` of a page. */
  htmlLang: Record<Side, string>;
  /** The `og:locale` of a page. */
  ogLocale: Record<Side, string>;
  money: Record<Side, MoneyStyle>;
  words: Record<Side, CountryWords>;
  /** Whether Ripio's app is where people buy and sell the token there. */
  ripioApp: boolean;
  /**
   * What a new fund proposes for its weekly fee and weekly cap, in the token's units. They are also the examples of how
   * to write an amount that a hint shows (amountExamples): the fee's for any amount, the cap's for the cap.
   */
  defaults: { weeklyFee: bigint; weeklyCap: bigint };
  /** Amounts the screens show as examples, in the token's units: an expense, Cargar gasto's placeholder. */
  examples: { expense: bigint };
};

/** What every format receives: the language, and the country whose money and clock it speaks. */
export type Speech = { locale: Locale; country: Country };

const UNIT = 10n ** 18n;

/** The agent's entry for a token the table names, so a token missing from CURRENCIES fails when this file loads. */
function tabled(token: Address): Currency {
  const currency = currencyOf(token);
  if (currency === undefined) throw new Error(`The agent's currencies don't have ${token}`);
  return currency;
}

export const COUNTRIES: Record<CountryCode, Country> = {
  AR: {
    code: "AR",
    currency: tabled(WARS),
    language: "es",
    dictionary: "rioplatense",
    timeZone: "America/Argentina/Buenos_Aires",
    intl: { own: "es-AR", en: "en-US" },
    twoDigitHour: { own: false, en: false },
    htmlLang: { own: "es-AR", en: "en" },
    ogLocale: { own: "es_AR", en: "en_US" },
    money: {
      own: { mark: "$", space: true, thousands: ".", decimal: ",", percentSpace: true },
      en: { mark: "ARS", space: true, thousands: ",", decimal: ".", percentSpace: false },
    },
    words: {
      own: { code: "ARS", token: "wARS", bankAccount: "CBU, CVU o alias", timeName: "hora de Argentina" },
      en: { code: "ARS", token: "wARS", bankAccount: "CBU, CVU or alias", timeName: "Argentina time" },
    },
    ripioApp: true,
    defaults: { weeklyFee: 10_000n * UNIT, weeklyCap: 60_000n * UNIT },
    examples: { expense: 45_000n * UNIT },
  },
  MX: {
    code: "MX",
    currency: tabled("0x337E7456B420bD3481e7FA61fA9850343d610d34"),
    language: "es",
    dictionary: "neutral",
    timeZone: "America/Mexico_City",
    intl: { own: "es-MX", en: "en-US" },
    twoDigitHour: { own: false, en: false },
    htmlLang: { own: "es-MX", en: "en" },
    ogLocale: { own: "es_MX", en: "en_US" },
    money: {
      own: { mark: "$", space: false, thousands: ",", decimal: ".", percentSpace: false },
      en: { mark: "MXN", space: true, thousands: ",", decimal: ".", percentSpace: false },
    },
    words: {
      own: { code: "MXN", token: "wMXN", bankAccount: "CLABE", timeName: "hora de Ciudad de México" },
      en: { code: "MXN", token: "wMXN", bankAccount: "CLABE", timeName: "Mexico City time" },
    },
    ripioApp: false,
    defaults: { weeklyFee: 100n * UNIT, weeklyCap: 600n * UNIT },
    examples: { expense: 450n * UNIT },
  },
  BR: {
    code: "BR",
    currency: tabled("0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0"),
    language: "pt",
    dictionary: "portuguese",
    timeZone: "America/Sao_Paulo",
    intl: { own: "pt-BR", en: "en-US" },
    twoDigitHour: { own: true, en: false },
    htmlLang: { own: "pt-BR", en: "en" },
    ogLocale: { own: "pt_BR", en: "en_US" },
    money: {
      own: { mark: "R$", space: true, thousands: ".", decimal: ",", percentSpace: false },
      en: { mark: "BRL", space: true, thousands: ",", decimal: ".", percentSpace: false },
    },
    words: {
      own: { code: "BRL", token: "wBRL", bankAccount: "chave Pix", timeName: "horário de Brasília" },
      en: { code: "BRL", token: "wBRL", bankAccount: "Pix key", timeName: "Brasília time" },
    },
    ripioApp: false,
    defaults: { weeklyFee: 30n * UNIT, weeklyCap: 180n * UNIT },
    examples: { expense: 135n * UNIT },
  },
  CO: {
    code: "CO",
    currency: tabled("0x8a1D45e102e886510e891d2Ec656a708991e2D76"),
    language: "es",
    dictionary: "neutral",
    timeZone: "America/Bogota",
    intl: { own: "es-CO", en: "en-US" },
    twoDigitHour: { own: false, en: false },
    htmlLang: { own: "es-CO", en: "en" },
    ogLocale: { own: "es_CO", en: "en_US" },
    money: {
      own: { mark: "$", space: true, thousands: ".", decimal: ",", percentSpace: false },
      en: { mark: "COP", space: true, thousands: ",", decimal: ".", percentSpace: false },
    },
    words: {
      own: { code: "COP", token: "wCOP", bankAccount: "cuenta bancaria o llave Bre-B", timeName: "hora de Colombia" },
      en: { code: "COP", token: "wCOP", bankAccount: "bank account or Bre-B key", timeName: "Colombia time" },
    },
    ripioApp: false,
    defaults: { weeklyFee: 20_000n * UNIT, weeklyCap: 120_000n * UNIT },
    examples: { expense: 90_000n * UNIT },
  },
};

/** The two languages a page of `country` speaks (spec, 6): the country's own, then English. */
export function languagesOf(country: Country): readonly [OwnLanguage, "en"] {
  return [country.language, "en"];
}

/** Whether a page of `country` speaks `locale`: its own language or English. */
export function speaks(country: Country, locale: Locale): boolean {
  return locale === "en" || locale === country.language;
}

/** The country's words in `speech`'s language: its bank account, its token, its clock. */
export function wordsOf(speech: Speech): CountryWords {
  return speech.country.words[sideOf(speech.locale)];
}

/** The country whose currency is `token`, whatever the address's case, or undefined for any other token. */
export function countryOfCurrency(token: Address): Country | undefined {
  return COUNTRY_CODES.map((code) => COUNTRIES[code]).find((country) => isAddressEqual(country.currency.token, token));
}

/**
 * The countries the web offers: those whose currency has `offered` in the agent's table, plus `extra` (a local run's
 * EXTRA_COUNTRIES), in COUNTRY_CODES's order and each once.
 */
export function offeredCountries(extra: readonly CountryCode[]): CountryCode[] {
  const offered = new Set(CURRENCIES.filter((currency) => currency.offered).map((currency) => currency.country));
  return COUNTRY_CODES.filter((code) => offered.has(code) || extra.includes(code));
}

/** The country of a request outside any fund: its IP's (Vercel's x-vercel-ip-country) if it's offered, else Argentina. */
export function requestCountry(ipCountry: string | null | undefined, offered: readonly CountryCode[]): CountryCode {
  const code = ipCountry?.toUpperCase();
  return isCountryCode(code) && offered.includes(code) ? code : DEFAULT_COUNTRY;
}
