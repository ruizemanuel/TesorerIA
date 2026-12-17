import type { Metadata } from "next";
import { isAddress } from "viem";
import { getFundCountry } from "./fund-country";
import { getLocale, getMessages } from "./i18n/server";
import { loadPublicFundScreen } from "./read-fund";
import { fundPageMetadata } from "./site-metadata";

/**
 * Its read is the page's own, in the page's language for the fund's country, so the title costs no other read of the
 * chain.
 */
export async function publicFundMetadata(address: string): Promise<Metadata> {
  if (!isAddress(address, { strict: false })) return {};
  const screen = await loadPublicFundScreen(address, await getLocale(await getFundCountry(address)));
  if (screen === null) return {};
  const m = await getMessages(screen.country);
  const { name } = screen.view;
  return fundPageMetadata(m, { title: name, description: m.meta.publicDescription(name) }, await getMessages());
}
