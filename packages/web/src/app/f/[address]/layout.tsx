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
 * The country a fund's pages speak: the fund's (spec, 6), read once for the layout and its page
 * (getExistingFundCountry). Where no fund is, at an address no fund has or one that isn't an address, its pages answer
 * 404 (not-found.tsx; those that ask for a session send a visitor without one to Entrar first), in the visitor's
 * country, as the root layout speaks it (getPageCountry). This layout sits outside the fund's error boundary (error.tsx
 * catches its pages, not it), so a read that fails here must not take the pages down: they get the visitor's country
 * too. The page asks for the same read, cached for the request, so it meets the same failure inside that boundary,
 * which retries by itself (spec, 9.2). The provider stays either way, so the layout's tree keeps its shape and a later
 * refresh that reads the country doesn't remount the chat below it.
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
 * A fund's pages share its chat (spec, 9.2): it lives here, so it outlasts the panel and the move to Movimientos.
 * Only its holder does: the AI SDK comes with the Agente panel, the first time it opens (agent-panel.tsx). They also
 * share their refresh, so a panel knows when one is on its way (RefreshProvider).
 *
 * They speak the fund's country, not the visitor's, in the language the request picks for it (spec, 6): the panels that
 * run in the browser read both from this provider, and the div's `lang` says it for everything below. The div is a
 * plain block, and the body it sits in lays out nothing by its children (no flex, no grid, no child selector), so the
 * pages sit in it as they sat in the body.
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
