import { formatMoney, formatPercent } from "../lib/format";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";

export function RulesCard({ view, m }: { view: FundView; m: Messages }) {
  const members = view.rows.length;
  const money = (units: bigint) => <span className="money">{formatMoney(units, m)}</span>;
  return (
    <section>
      <h2 className="text-[17px] font-semibold [font-stretch:87%]">{m.rules.title}</h2>
      <p className="mt-1.5 text-muted">
        {m.rules.text(money(view.weeklyCap), view.agreedExpense, money(view.leftThisWeek), view.votesRequired, members)}
        {view.feeBps > 0 && ` ${m.rules.fee(formatPercent(view.feeBps, m))}`}
      </p>
    </section>
  );
}
