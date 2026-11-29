import { COUNTRIES, type CountryCode, PAGE_COUNTRY_HEADER, isCountryCode } from "../countries";
import { IP_COUNTRY_HEADER, visitorCountry } from "../countries-env";
import { LOCALE_COOKIE, type Locale, pickLocale } from "./locales";
import { type Messages, messagesFor } from "./messages";

/**
 * The country of an API request outside any fund (spec, 6): the one of the page that asked (PAGE_COUNTRY_HEADER), any
 * country with a table, offered or not, since a fund keeps its country after the country is turned off; else its IP's,
 * if it's offered, else Argentina. The hint only picks a language: anyone can send it, and nothing else reads it.
 */
export function requestCountryOf(request: Request): CountryCode {
  const page = request.headers.get(PAGE_COUNTRY_HEADER);
  return isCountryCode(page) ? page : visitorCountry(request.headers.get(IP_COUNTRY_HEADER));
}

/** One cookie's value from a Cookie header, or undefined. */
function cookieValue(header: string, name: string): string | undefined {
  for (const pair of header.split(";")) {
    const [key, ...value] = pair.split("=");
    if (key?.trim() === name) return value.join("=").trim();
  }
  return undefined;
}

/**
 * The language of an API request about `country`, from its own headers (spec, 6): between the country's own and
 * English, as its page would pick it (pickLocale). What a route answers its errors in.
 */
export function localeOf(request: Request, country: CountryCode): Locale {
  const ask = { cookie: cookieValue(request.headers.get("cookie") ?? "", LOCALE_COOKIE), acceptLanguage: request.headers.get("accept-language") };
  return pickLocale(ask, COUNTRIES[country].language);
}

/**
 * What a route answers in: for `country`, in the request's language for it (`localeOf`). The country comes first, since
 * it decides which languages there are. A route that knows its fund passes the fund's; one that doesn't, or doesn't
 * yet, gets the request's (requestCountryOf).
 */
export function messagesOf(request: Request, country?: CountryCode): Messages {
  const spoken = country ?? requestCountryOf(request);
  return messagesFor(localeOf(request, spoken), spoken);
}
