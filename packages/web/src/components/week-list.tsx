import { COUNTRIES, type CountryCode } from "../lib/countries";
import { moneyFor } from "../lib/format";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";
import { Card, CardTitle } from "./ui";
import { WeekProgress, WeekRows } from "./week-progress";

export function WeekList({
  view,
  justPaid = false,
  m,
  fundCountry,
}: {
  view: FundView;
  justPaid?: boolean;
  m: Messages;
  fundCountry: CountryCode;
}) {
  const money = moneyFor(COUNTRIES[fundCountry], m);
  return (
    <Card className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <CardTitle>{m.week.title}</CardTitle>
        <p className="money text-[13px] text-muted">{m.week.dues(money(view.weeklyFee))}</p>
      </div>
      <WeekProgress view={view} m={m} />
      <WeekRows view={view} justPaid={justPaid} m={m} fundCountry={fundCountry} />
    </Card>
  );
}
