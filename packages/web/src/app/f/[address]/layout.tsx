import { shortMessage } from "@tesoreria/agent";
import type { ReactNode } from "react";
import { isAddress } from "viem";
import { ChatProvider } from "../../../components/chat-provider";
import { RefreshProvider } from "../../../components/refresh-provider";
import { COUNTRIES, type CountryCode } from "../../../lib/countries";
import { getExistingFundCountry } from "../../../lib/fund-country";
import { LocaleProvider } from "../../../lib/i18n/client";
import { sideOf } from "../../../lib/i18n/locales";
import { getLocale, getPageCountry } from "../../../lib/i18n/server";

/**
 * This layout sits outside the fund's error boundary (error.tsx catches its pages, not it), so a failed read falls back
 * to the visitor's country; the page's own read, cached for the request, meets the failure inside that boundary. The
 * provider stays either way, so a later refresh that reads the country doesn't remount the chat below it.
 */
async function pagesCountry(address: string): Promise<CountryCode> {
  if (!isAddress(address, { strict: false })) return getPageCountry();
  try {
    return (await getExistingFundCountry(address)) ?? (await getPageCountry());
  } catch (error) {
    console.error(`The fund's layout could not read the country of ${address}: ${shortMessage(error)}`);
    return getPageCountry();
  }
}

/**
 * The chat lives here, so it outlasts the panel and the move to Movimientos. The div is a plain block, and the body lays
 * out nothing by its children (no flex, no grid, no child selector), so the pages sit in it as they sat in the body.
 */
export default async function FundLayout({ children, params }: { children: ReactNode; params: Promise<{ address: string }> }) {
  const { address } = await params;
  const country = await pagesCountry(address);
  const locale = await getLocale(country);
  // Keyed by the fund: another fund gets its own conversation.
  return (
    <LocaleProvider locale={locale} country={country}>
      <div lang={COUNTRIES[country].htmlLang[sideOf(locale)]}>
        <RefreshProvider>
          <ChatProvider key={address.toLowerCase()} fund={address}>
            {children}
          </ChatProvider>
        </RefreshProvider>
      </div>
    </LocaleProvider>
  );
}
