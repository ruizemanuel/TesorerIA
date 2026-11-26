import { type CountryCode, PAGE_COUNTRY_HEADER, isCountryCode } from "../countries";
import { IP_COUNTRY_HEADER, visitorCountry } from "../countries-env";
import { localeOf } from "./locales";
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

/**
 * What a route answers in: the request's language (`localeOf`), for `country`. A route that knows its fund passes the
 * fund's; one that doesn't, or doesn't yet, gets the request's (requestCountryOf).
 */
export function messagesOf(request: Request, country?: CountryCode): Messages {
  return messagesFor(localeOf(request), country ?? requestCountryOf(request));
}
