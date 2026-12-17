import { COUNTRIES, type Country, type CountryCode, speaks } from "../countries";
import { en } from "./en";
import { enReais } from "./en-reais";
import { type Dictionary, es } from "./es";
import type { Locale } from "./locales";
import { neutral } from "./neutral";
import { pt } from "./pt";

export type { Dictionary };

export type Messages = Dictionary & { country: Country };

export const DICTIONARIES: Record<Country["dictionary"], Dictionary> = { rioplatense: es, neutral, portuguese: pt };

export const ENGLISH_OF: Record<CountryCode, Dictionary> = { AR: en, MX: en, BR: enReais, CO: en };

/** The browser gets them all, about 20 KB compressed, and no wait when the language changes. */
export const ALL_DICTIONARIES: readonly Dictionary[] = [es, neutral, pt, en, enReais];

function dictionaryOf(locale: Locale, country: Country): Dictionary {
  return locale === "en" ? ENGLISH_OF[country.code] : DICTIONARIES[country.dictionary];
}

/** One object per language and country, so the same page's `m` is the same object every time it's asked for. */
const MESSAGES = new Map<string, Messages>();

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
