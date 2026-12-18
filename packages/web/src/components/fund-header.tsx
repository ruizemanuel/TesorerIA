import type { Address } from "viem";
import { formatMoney } from "../lib/format";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";
import { AccountHolding } from "./account-holding";
import { FundNameRow } from "./bars";
import { CountUp } from "./count-up";
import { PanelLink } from "./panel-link";
import { BigAmount, buttonClass } from "./ui";

export function FundHeader({
  view,
  readOnly,
  previousBalance,
  userName,
  account,
  m,
}: {
  view: FundView;
  readOnly: boolean;
  previousBalance?: bigint;
  userName?: string;
  account?: Address;
  m: Messages;
}) {
  const { me } = view;
  const money = (units: bigint) => <span className="money">{formatMoney(units, m)}</span>;
  return (
    <section className="lg:rounded-3xl lg:border lg:border-line/70 lg:bg-surface">
      <div className="mx-auto max-w-[560px] px-4 pb-6 pt-1.5 lg:max-w-none lg:p-6">
        <div className="lg:hidden">
          <FundNameRow fundName={view.name} address={view.address} userName={userName} m={m} />
        </div>
        <p className="mt-3 text-sm text-muted lg:mt-0">{m.fund.inFund}</p>
        <p className="money mt-1 text-[60px] font-semibold leading-none tracking-[-0.045em] lg:text-[64px]">
          {previousBalance === undefined ? <BigAmount text={formatMoney(view.balance, m)} /> : <CountUp from={previousBalance} to={view.balance} />}
        </p>
        {me !== null && (
          <>
            <p
              className={`mt-3 inline-block rounded-full px-3 py-1 text-sm font-semibold ${me.owed === 0n ? "bg-ok-tint text-ok" : "bg-owe-tint text-owe"}`}
            >
              {me.owed > 0n ? m.fund.owe(money(me.owed)) : me.ahead > 0n ? m.fund.upToDateAhead(money(me.ahead)) : m.fund.upToDate}
            </p>
            <p className="mt-2 text-sm text-muted">{m.fund.share(money(me.share))}</p>
          </>
        )}
        {/* Keyed on the fund's balance: a contribution changes it, and the line reads the account again at once. */}
        {!readOnly && account !== undefined && (
          <AccountHolding key={view.balance.toString()} account={account} currency={view.currency} dollar={view.dollar} />
        )}
        {!readOnly && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <PanelLink href="?p=aportar" className={buttonClass("primary")}>
              {m.fund.contribute}
            </PanelLink>
            <PanelLink href="?p=gasto" className={buttonClass("secondary")}>
              {m.fund.addExpense}
            </PanelLink>
          </div>
        )}
      </div>
    </section>
  );
}
