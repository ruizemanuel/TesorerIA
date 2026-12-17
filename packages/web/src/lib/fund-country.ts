import { eq } from "drizzle-orm";
import { cache } from "react";
import { type Address, getAddress, isAddress } from "viem";
import { type CountryCode, DEFAULT_COUNTRY, countryOfCurrency } from "./countries";
import { type Db, getDb } from "./db/client";
import { funds } from "./db/schema";
import { draftById } from "./funds";

export function countryCodeOf(currency: Address): CountryCode {
  return countryOfCurrency(currency)?.code ?? DEFAULT_COUNTRY;
}

/**
 * A fund's currency never changes, and its address, once it has one, never goes. An address no fund has isn't kept:
 * a draft can be created there later. Kept per database, so one database's funds never answer for another's.
 */
const knownCountries = new WeakMap<Db, Map<Address, CountryCode>>();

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

export async function fundCountryOf(db: Db, address: Address): Promise<CountryCode> {
  return (await existingFundCountryOf(db, address)) ?? DEFAULT_COUNTRY;
}

export const getExistingFundCountry = cache(
  async (address: Address): Promise<CountryCode | undefined> => existingFundCountryOf(await getDb(), address),
);

export async function getFundCountry(address: Address): Promise<CountryCode> {
  return (await getExistingFundCountry(address)) ?? DEFAULT_COUNTRY;
}

export async function draftCountryOf(db: Db, id: string): Promise<CountryCode | undefined> {
  const draft = await draftById(db, id);
  return draft === null ? undefined : countryCodeOf(draft.currency);
}

export async function pathCountryOf(db: Db, path: string): Promise<CountryCode | undefined> {
  const [, root, first, second] = (path.split(/[?#]/)[0] ?? "").split("/");
  if (root !== "f" || first === undefined) return undefined;
  if (first === "borrador") return second ? draftCountryOf(db, second) : undefined;
  return isAddress(first, { strict: false }) ? existingFundCountryOf(db, first) : undefined;
}
