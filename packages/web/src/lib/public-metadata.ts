import type { Metadata } from "next";
import { isAddress } from "viem";
import { getFundCountry } from "./fund-country";
import { getLocale, getMessages } from "./i18n/server";
import { loadPublicFundScreen } from "./read-fund";
import { fundPageMetadata } from "./site-metadata";

/**
 * A fund's public pages, titled with its name in the link preview (spec, 9.6), in the fund's country (spec, 6). Its read
 * is the page's own, in the page's language for the fund's country and kept for 45 seconds, so the title costs no other
 * read of the chain. A fund that isn't public keeps the site's title. Its preview has the image of its language, whatever
 * the visitor's page says (fundPageMetadata, which gets what the site says on it).
 */
export async function publicFundMetadata(address: string): Promise<Metadata> {
  if (!isAddress(address, { strict: false })) return {};
  const screen = await loadPublicFundScreen(address, await getLocale(await getFundCountry(address)));
  if (screen === null) return {};
  const m = await getMessages(screen.country);
  const { name } = screen.view;
  return fundPageMetadata(m, { title: name, description: m.meta.publicDescription(name) }, await getMessages());
}
