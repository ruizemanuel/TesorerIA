import { COUNTRIES, type CountryCode, PAGE_COUNTRY_HEADER, isCountryCode } from "../countries";
import { IP_COUNTRY_HEADER, visitorCountry } from "../countries-env";
import { LOCALE_COOKIE, type Locale, pickLocale } from "./locales";
import { type Messages, messagesFor } from "./messages";

/**
 * The page's header may name any country with a table, offered or not, since a fund keeps its country after the
 * country is turned off. It only picks a language: anyone can send it, and nothing else reads it.
 */
export function requestCountryOf(request: Request): CountryCode {
  const page = request.headers.get(PAGE_COUNTRY_HEADER);
  return isCountryCode(page) ? page : visitorCountry(request.headers.get(IP_COUNTRY_HEADER));
}

function cookieValue(header: string, name: string): string | undefined {
  for (const pair of header.split(";")) {
    const [key, ...value] = pair.split("=");
    if (key?.trim() === name) return value.join("=").trim();
  }
  return undefined;
}

export function localeOf(request: Request, country: CountryCode): Locale {
  const ask = { cookie: cookieValue(request.headers.get("cookie") ?? "", LOCALE_COOKIE), acceptLanguage: request.headers.get("accept-language") };
  return pickLocale(ask, COUNTRIES[country].language);
}

export function messagesOf(request: Request, country?: CountryCode): Messages {
  const spoken = country ?? requestCountryOf(request);
  return messagesFor(localeOf(request, spoken), spoken);
}
