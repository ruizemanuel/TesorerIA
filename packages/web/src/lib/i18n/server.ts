import { cookies, headers } from "next/headers";
import { cache } from "react";
import { COUNTRIES, type CountryCode } from "../countries";
import { IP_COUNTRY_HEADER, visitorCountry } from "../countries-env";
import { type Locale, LOCALE_COOKIE, pickLocale } from "./locales";
import { type Messages, messagesFor } from "./messages";

export const getLocale = cache(async (country: CountryCode): Promise<Locale> => {
  const [jar, list] = await Promise.all([cookies(), headers()]);
  return pickLocale({ cookie: jar.get(LOCALE_COOKIE)?.value, acceptLanguage: list.get("accept-language") }, COUNTRIES[country].language);
});

export const getPageCountry = cache(async (): Promise<CountryCode> => visitorCountry((await headers()).get(IP_COUNTRY_HEADER)));

export async function getMessages(country?: CountryCode): Promise<Messages> {
  const spoken = country ?? (await getPageCountry());
  return messagesFor(await getLocale(spoken), spoken);
}
