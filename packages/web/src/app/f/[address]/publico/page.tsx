import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { isAddress } from "viem";
import { FundScreenView } from "../../../../components/fund-screen";
import { PanelHost } from "../../../../components/panel-host";
import { receiptPanels } from "../../../../components/receipt";
import { summaryPanels } from "../../../../components/summary-panels";
import { getFundCountry } from "../../../../lib/fund-country";
import { getLocale, getMessages } from "../../../../lib/i18n/server";
import { publicFundMetadata } from "../../../../lib/public-metadata";
import { loadPublicFundScreen } from "../../../../lib/read-fund";

export async function generateMetadata({ params }: { params: Promise<{ address: string }> }): Promise<Metadata> {
  return publicFundMetadata((await params).address);
}

/** The real group's fund, read-only, for anyone (spec, 9.2): no actions and no chat. Its comprobantes open in place. */
export default async function PublicFundPage({ params }: { params: Promise<{ address: string }> }) {
  await connection(); // it reads the database and the chain, so it's never prerendered at build time
  const { address } = await params;
  if (!isAddress(address, { strict: false })) notFound();
  const screen = await loadPublicFundScreen(address, await getLocale(await getFundCountry(address)));
  if (screen === null) notFound();
  const m = await getMessages(screen.country);
  const receipts = receiptPanels(screen.timeline, new Date(), m);
  const summaries = summaryPanels(screen.weekSummaries, { shareable: false });
  const panel = <PanelHost closeHref={`/f/${screen.view.address}/publico`} receipts={receipts} summaries={summaries} />;
  return <FundScreenView screen={screen} user={null} m={m} panel={panel} />;
}
