import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { isAddress } from "viem";
import { AccountPanel } from "../../../components/account-panel";
import { AgentPanel } from "../../../components/agent-panel";
import { CashOutPanel } from "../../../components/cash-out-panel";
import { ContributePanel } from "../../../components/contribute-panel";
import { ExpensePanel } from "../../../components/expense-panel";
import { FundScreenView } from "../../../components/fund-screen";
import { PanelHost } from "../../../components/panel-host";
import { receiptPanels } from "../../../components/receipt";
import { RememberFund } from "../../../components/remember-fund";
import { summaryPanels } from "../../../components/summary-panels";
import { chatEnabled } from "../../../lib/chat/model";
import { currentUser } from "../../../lib/current-user";
import { getDb } from "../../../lib/db/client";
import { env } from "../../../lib/env";
import { getFundCountry } from "../../../lib/fund-country";
import { fundsOf } from "../../../lib/funds";
import { yourFunds } from "../../../lib/home";
import { getLocale, getMessages } from "../../../lib/i18n/server";
import { requestsOf } from "../../../lib/join-requests";
import { keyChangeOf } from "../../../lib/key-change";
import { loadFundScreen } from "../../../lib/read-fund";
import { safeNext } from "../../../lib/safe-next";
import { getSession } from "../../../lib/session";

type Search = { aporte?: string };

/**
 * The inicio of a fund (spec, 9.2). The panels (`?p=…`) live in the URL, so the back button closes them, but they
 * open and close in the browser (PanelHost): their content comes with the page.
 */
export default async function FundPage({ params, searchParams }: { params: Promise<{ address: string }>; searchParams: Promise<Search> }) {
  await connection(); // it depends on who's asking and reads the chain, so it's never prerendered at build time
  const { address } = await params;
  const search = await searchParams;
  if (!isAddress(address, { strict: false })) notFound();
  const user = await currentUser();
  if (user === null) redirect(`/entrar?next=${encodeURIComponent(safeNext(`/f/${address}`))}`);
  const screen = await loadFundScreen(address, user, { locale: await getLocale(await getFundCountry(address)) });
  if (screen === null) notFound();
  const m = await getMessages(screen.country);
  const here = `/f/${screen.view.address}`;
  const chat = chatEnabled();
  const db = await getDb();
  // Tus fondos comes with the page, like every panel's content (spec, 9.4 C). So does the request to swap the passkey
  // of the old site for one of this one (spec, 9.5): from the database alone, since /api/me reads the chain.
  const { RP_ID, KEY_CHANGE_PILOT } = env();
  const [mine, requests, asked] = await Promise.all([
    fundsOf(db, user.id),
    requestsOf(db, user.id),
    keyChangeOf(db, user, await getSession(), { rpId: RP_ID, pilot: KEY_CHANGE_PILOT }),
  ]);
  const funds = yourFunds({ funds: mine, requests, current: screen.view.address });
  const keyChange = { due: asked.due, resume: asked.pending !== null };

  const panel = (
    <PanelHost
      closeHref={here}
      panels={{
        aportar: (
          <ContributePanel
            fund={screen.view.address}
            version={screen.view.version}
            account={user.account}
            currency={screen.view.currency}
            dollar={screen.view.dollar}
            feeBps={screen.view.feeBps}
            balance={screen.view.balance}
            counted={screen.view.counted}
            balanceCap={screen.view.balanceCap}
            owed={screen.view.me?.owed ?? 0n}
            weeklyFee={screen.view.weeklyFee}
            contributionOnItsWay={screen.contributionOnItsWay}
          />
        ),
        gasto: (
          <ExpensePanel
            fund={screen.view.address}
            agreedExpense={screen.view.agreedExpense}
            proposalsLeft={screen.proposalsLeft}
            giveBackMax={screen.giveBackMax}
          />
        ),
        cuenta: (
          <AccountPanel
            userName={user.name}
            account={user.account}
            currency={screen.view.currency}
            dollar={screen.view.dollar}
            funds={funds}
            fundName={screen.view.name}
            invite={screen.invite}
            keyChange={keyChange}
          />
        ),
        pesos: (
          <CashOutPanel
            fund={screen.view.address}
            account={user.account}
            currency={screen.view.currency}
            dollar={screen.view.dollar}
            cashOutOnItsWay={screen.cashOutOnItsWay}
          />
        ),
        agente: chat ? (
          <AgentPanel
            fund={screen.view.address}
            userName={user.name}
            rules={{
              agreedExpense: screen.view.agreedExpense,
              leftThisWeek: screen.view.leftThisWeek,
              votesRequired: screen.view.votesRequired,
              members: screen.view.rows.length,
            }}
          />
        ) : undefined,
      }}
      receipts={receiptPanels(screen.timeline, new Date(), m)}
      summaries={summaryPanels(screen.weekSummaries, { shareable: true })}
    />
  );

  // After your contribution is confirmed the web comes back with the balance it had before (the one moment, spec 9.2).
  const previousBalance = typeof search.aporte === "string" && /^\d{1,78}$/.test(search.aporte) ? BigInt(search.aporte) : undefined;
  return (
    <>
      <RememberFund fund={screen.view.address} />
      <FundScreenView screen={screen} user={user} m={m} panel={panel} previousBalance={previousBalance} chat={chat} keyChange={keyChange} />
    </>
  );
}
