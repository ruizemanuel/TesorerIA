import { eq } from "drizzle-orm";
import { cache } from "react";
import { type Address, getAddress, isAddress } from "viem";
import { type CountryCode, DEFAULT_COUNTRY, countryOfCurrency } from "./countries";
import { type Db, getDb } from "./db/client";
import { funds } from "./db/schema";
import { draftById } from "./funds";

/** The country whose currency `currency` is, for whoever already has it: Argentina for one without a country here. */
export function countryCodeOf(currency: Address): CountryCode {
  return countryOfCurrency(currency)?.code ?? DEFAULT_COUNTRY;
}

/**
 * The countries of the funds a database has, by address, as this process has read them: a fund's currency never
 * changes, and its address, once it has one, never goes, so a warm public view or portada asks the database nothing
 * for it. An address no fund has isn't kept: a draft can be created there later. Kept per database (a server has one,
 * getDb), so one database's funds never answer for another's.
 */
const knownCountries = new WeakMap<Db, Map<Address, CountryCode>>();

/**
 * The country of the fund at `address` (spec, 6): its currency's, from its row, whatever its status, or undefined when no
 * fund has that address. Read once per process for a fund that exists (knownCountries).
 */
export async function existingFundCountryOf(db: Db, address: Address): Promise<CountryCode | undefined> {
  const fundAddress = getAddress(address);
  const known = knownCountries.get(db) ?? new Map<Address, CountryCode>();
  const kept = known.get(fundAddress);
  if (kept !== undefined) return kept;
  const [fund] = await db.select({ currency: funds.currency }).from(funds).where(eq(funds.address, fundAddress));
  if (fund === undefined) return undefined;
  const country = countryCodeOf(getAddress(fund.currency));
  knownCountries.set(db, known.set(fundAddress, country));
  return country;
}

/**
 * The country a fund speaks (existingFundCountryOf). Argentina when no fund has that address, as every page and route
 * said before there was more than one country.
 */
export async function fundCountryOf(db: Db, address: Address): Promise<CountryCode> {
  return (await existingFundCountryOf(db, address)) ?? DEFAULT_COUNTRY;
}

/**
 * The country of the fund at `address`, or undefined when no fund has it (existingFundCountryOf), read once per request,
 * and once per process for a fund that exists: the fund's layout and its page both need it before anything else, since
 * it decides the page's language (getLocale).
 */
export const getExistingFundCountry = cache(
  async (address: Address): Promise<CountryCode | undefined> => existingFundCountryOf(await getDb(), address),
);

/** The country a fund speaks (getExistingFundCountry), Argentina when no fund has that address (fundCountryOf). */
export async function getFundCountry(address: Address): Promise<CountryCode> {
  return (await getExistingFundCountry(address)) ?? DEFAULT_COUNTRY;
}

/** The country of the draft `id`, whatever its status, or undefined without one: a route then speaks the request's. */
export async function draftCountryOf(db: Db, id: string): Promise<CountryCode | undefined> {
  const draft = await draftById(db, id);
  return draft === null ? undefined : countryCodeOf(draft.currency);
}

/**
 * The country of the page at `path` (a path on this site, as safeNext gives it) when it's a fund's or a draft's that
 * exists: `/f/<address>…` or `/f/borrador/<id>…`. Undefined for any other page, an address that isn't one or that no
 * fund has, and a draft that doesn't exist.
 */
export async function pathCountryOf(db: Db, path: string): Promise<CountryCode | undefined> {
  const [, root, first, second] = (path.split(/[?#]/)[0] ?? "").split("/");
  if (root !== "f" || first === undefined) return undefined;
  if (first === "borrador") return second ? draftCountryOf(db, second) : undefined;
  return isAddress(first, { strict: false }) ? existingFundCountryOf(db, first) : undefined;
}
