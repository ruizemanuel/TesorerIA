import { formatMoney, formatPercent } from "../lib/format";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";
import { Card, CardTitle } from "./ui";

export function RulesCard({ view, m }: { view: FundView; m: Messages }) {
  const members = view.rows.length;
  const money = (units: bigint) => <span className="money">{formatMoney(units, m)}</span>;
  return (
    <Card>
      <CardTitle>{m.rules.title}</CardTitle>
      <p className="mt-1.5">
        {m.rules.text(money(view.weeklyCap), view.agreedExpense, money(view.leftThisWeek), view.votesRequired, members)}
        {view.feeBps > 0 && ` ${m.rules.fee(formatPercent(view.feeBps, m))}`}
      </p>
    </Card>
  );
}
