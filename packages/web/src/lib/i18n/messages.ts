import { COUNTRIES, type Country, type CountryCode, speaks } from "../countries";
import { en } from "./en";
import { enReais } from "./en-reais";
import { type Dictionary, es } from "./es";
import type { Locale } from "./locales";
import { neutral } from "./neutral";
import { pt } from "./pt";

export type { Dictionary };

/**
 * What a page says, and the country it says it for: its money, its clock and its words. It has `locale` and `country`,
 * so it is a Speech, and `m` goes as it is to the formats (formatMoney(x, m)).
 */
export type Messages = Dictionary & { country: Country };

/** Each country's own dictionary, by the one it reads (Country.dictionary). */
export const DICTIONARIES: Record<Country["dictionary"], Dictionary> = { rioplatense: es, neutral, portuguese: pt };

/** Each country's English: `en`, but in Brazil, whose English says reais where `en` says pesos (enReais). */
export const ENGLISH_OF: Record<CountryCode, Dictionary> = { AR: en, MX: en, BR: enReais, CO: en };

/**
 * Every dictionary a page may speak: the Rioplatense, the neutral, the Portuguese and the two Englishes. The browser
 * gets them all, about 20 KB compressed, and no wait when the language changes.
 */
export const ALL_DICTIONARIES: readonly Dictionary[] = [es, neutral, pt, en, enReais];

/** The dictionary of a language a country speaks: the country's own (Country.dictionary), or its English. */
function dictionaryOf(locale: Locale, country: Country): Dictionary {
  return locale === "en" ? ENGLISH_OF[country.code] : DICTIONARIES[country.dictionary];
}

/** One object per language and country, so the same page's `m` is the same object every time it's asked for. */
const MESSAGES = new Map<string, Messages>();

/**
 * What a page of `country` says in `locale`. A language the country doesn't speak, like Portuguese in Argentina, gets
 * the country's English, never another country's language: the same object as asking for English.
 */
export function messagesFor(locale: Locale, country: CountryCode): Messages {
  if (!speaks(COUNTRIES[country], locale)) return messagesFor("en", country);
  const key = `${locale}:${country}`;
  let messages = MESSAGES.get(key);
  if (messages === undefined) {
    messages = { ...dictionaryOf(locale, COUNTRIES[country]), country: COUNTRIES[country] };
    MESSAGES.set(key, messages);
  }
  return messages;
}
