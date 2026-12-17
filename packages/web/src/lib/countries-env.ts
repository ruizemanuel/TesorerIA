import { type CountryCode, DEFAULT_COUNTRY, offeredCountries, requestCountry } from "./countries";
import { env } from "./env";

/** Apart from countries.ts so that one never reads the environment and the browser can import it. */
export function offeredNow(): CountryCode[] {
  return offeredCountries(env().EXTRA_COUNTRIES);
}

export const IP_COUNTRY_HEADER = "x-vercel-ip-country";

export function visitorCountry(ipCountry: string | null): CountryCode {
  return ipCountry === null ? DEFAULT_COUNTRY : requestCountry(ipCountry, offeredNow());
}
