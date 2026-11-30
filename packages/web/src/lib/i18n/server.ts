import { cookies, headers } from "next/headers";
import { cache } from "react";
import { COUNTRIES, type CountryCode } from "../countries";
import { IP_COUNTRY_HEADER, visitorCountry } from "../countries-env";
import { type Locale, LOCALE_COOKIE, pickLocale } from "./locales";
import { type Messages, messagesFor } from "./messages";

/**
 * The language of a page of `country` (spec, 6): its cookie, or else the browser's, between the country's own and
 * English (pickLocale). Read once per request and country.
 */
export const getLocale = cache(async (country: CountryCode): Promise<Locale> => {
  const [jar, list] = await Promise.all([cookies(), headers()]);
  return pickLocale({ cookie: jar.get(LOCALE_COOKIE)?.value, acceptLanguage: list.get("accept-language") }, COUNTRIES[country].language);
});

/**
 * The country of a page outside any fund (spec, 6): the IP's, if this deployment offers it, else Argentina. A fund's
 * pages speak the fund's instead (getExistingFundCountry), or this one where no fund is. Read once per request.
 */
export const getPageCountry = cache(async (): Promise<CountryCode> => visitorCountry((await headers()).get(IP_COUNTRY_HEADER)));

/**
 * The page's dictionary, for `country`: the page's own (getPageCountry) when it doesn't say. The country comes first,
 * since it decides which languages there are, and the language is the page's for it (getLocale).
 */
export async function getMessages(country?: CountryCode): Promise<Messages> {
  const spoken = country ?? (await getPageCountry());
  return messagesFor(await getLocale(spoken), spoken);
}
