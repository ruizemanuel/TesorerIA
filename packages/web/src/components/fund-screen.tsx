import type { ReactNode } from "react";
import type { CurrentUser } from "../lib/current-user";
import type { Messages } from "../lib/i18n/messages";
import type { FundScreen } from "../lib/read-fund";
import { splitYourTurn } from "../lib/timeline";
import { AgentButton, TabBar, TopBar } from "./bars";
import { FundHeader } from "./fund-header";
import { type KeyChangeAsk, KeyChangeCard } from "./key-change-card";
import { LatestMovements, movementsPath } from "./latest-movements";
import { LiveFund } from "./live-fund";
import { PublicNotice } from "./public-notice";
import { RulesCard } from "./rules-card";
import { Card, CardTitle } from "./ui";
import { WeekList } from "./week-list";
import { YourTurn } from "./your-turn";

const PHONE_LATEST = 3;
const DESKTOP_LATEST = 8;

export function FundScreenView({
  screen,
  user,
  m,
  panel,
  previousBalance,
  chat = false,
  keyChange,
}: {
  screen: FundScreen;
  user: CurrentUser | null;
  m: Messages;
  panel?: ReactNode;
  previousBalance?: bigint;
  chat?: boolean;
  keyChange?: KeyChangeAsk;
}) {
  const { view, timeline, publicView } = screen;
  const userName = publicView ? undefined : user?.name;
  const { yourTurn, rest } = splitYourTurn(timeline, { closed: view.closed });
  const list = {
    fund: view.address,
    fundName: view.name,
    now: new Date(),
    readOnly: publicView,
    closed: view.closed,
    viewerName: userName,
    m,
  };
  const movements = { ...list, items: rest, href: movementsPath(view.address, publicView) };
  return (
    <div className="min-h-dvh pb-24 lg:pb-0">
      <TopBar fundName={view.name} address={view.address} userName={userName} m={m} />
      {publicView && <PublicNotice m={m} />}
      <main className="grid gap-3 lg:mx-auto lg:max-w-[1120px] lg:grid-cols-[380px_1fr] lg:items-start lg:gap-4 lg:p-7">
        <div className="grid gap-3 lg:gap-4">
          <FundHeader
            view={view}
            readOnly={publicView}
            previousBalance={previousBalance}
            userName={userName}
            account={publicView ? undefined : user?.account}
            m={m}
          />
          <div className="mx-auto grid w-full max-w-[560px] gap-3 px-4 lg:max-w-none lg:gap-4 lg:px-0">
            {!publicView && keyChange !== undefined && <KeyChangeCard due={keyChange.due} resume={keyChange.resume} />}
            <YourTurn items={yourTurn} {...list} />
            <WeekList view={view} justPaid={previousBalance !== undefined} m={m} fundCountry={screen.country} />
            <Card className="lg:hidden">
              <CardTitle>{m.movements.latest}</CardTitle>
              <LatestMovements shown={PHONE_LATEST} {...movements} />
            </Card>
            <RulesCard view={view} m={m} />
          </div>
        </div>
        <Card className="hidden lg:block">
          <CardTitle>{m.movements.title}</CardTitle>
          <LatestMovements shown={DESKTOP_LATEST} {...movements} />
        </Card>
      </main>
      {!publicView && <TabBar address={view.address} active="inicio" chat={chat} m={m} />}
      {!publicView && <LiveFund fund={view.address} block={screen.block} />}
      {!publicView && chat && <AgentButton address={view.address} m={m} />}
      {panel}
    </div>
  );
}
