import { CURRENCIES, type Currency, WARS, currencyOf } from "@tesoreria/agent";
import { type Address, isAddressEqual } from "viem";
import { type Locale, type OwnLanguage, type Side, sideOf } from "./i18n/locales";

/** Which of these the web offers is another matter. */
export type CountryCode = "AR" | "MX" | "BR" | "CO";
export const COUNTRY_CODES: readonly CountryCode[] = ["AR", "MX", "BR", "CO"];
export const DEFAULT_COUNTRY: CountryCode = "AR";

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === "string" && (COUNTRY_CODES as readonly string[]).includes(value);
}

/**
 * A route that knows no fund of its own answers in the language of the asking page's country, so a Mexican fund's page
 * never reads Rioplatense from one, whatever the IP.
 */
export const PAGE_COUNTRY_HEADER = "x-page-country";

/** In English the mark is the currency's code, since there "$" would read as dollars. */
export type MoneyStyle = { mark: string; space: boolean; thousands: "." | ","; decimal: "," | "."; percentSpace: boolean };

export type CountryWords = {
  code: string;
  token: string;
  bankAccount: string;
  timeName: string;
};

export type Country = {
  code: CountryCode;
  currency: Currency;
  language: OwnLanguage;
  dictionary: "rioplatense" | "neutral" | "portuguese";
  timeZone: string;
  intl: Record<Side, string>;
  twoDigitHour: Record<Side, boolean>;
  htmlLang: Record<Side, string>;
  ogLocale: Record<Side, string>;
  money: Record<Side, MoneyStyle>;
  words: Record<Side, CountryWords>;
  ripioApp: boolean;
  defaults: { weeklyFee: bigint; weeklyCap: bigint };
  examples: { expense: bigint };
};

export type Speech = { locale: Locale; country: Country };

const UNIT = 10n ** 18n;

/** A token missing from CURRENCIES fails when this file loads. */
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

export function languagesOf(country: Country): readonly [OwnLanguage, "en"] {
  return [country.language, "en"];
}

export function speaks(country: Country, locale: Locale): boolean {
  return locale === "en" || locale === country.language;
}

export function wordsOf(speech: Speech): CountryWords {
  return speech.country.words[sideOf(speech.locale)];
}

export function countryOfCurrency(token: Address): Country | undefined {
  return COUNTRY_CODES.map((code) => COUNTRIES[code]).find((country) => isAddressEqual(country.currency.token, token));
}

export function offeredCountries(extra: readonly CountryCode[]): CountryCode[] {
  const offered = new Set(CURRENCIES.filter((currency) => currency.offered).map((currency) => currency.country));
  return COUNTRY_CODES.filter((code) => offered.has(code) || extra.includes(code));
}

export function requestCountry(ipCountry: string | null | undefined, offered: readonly CountryCode[]): CountryCode {
  const code = ipCountry?.toUpperCase();
  return isCountryCode(code) && offered.includes(code) ? code : DEFAULT_COUNTRY;
}
