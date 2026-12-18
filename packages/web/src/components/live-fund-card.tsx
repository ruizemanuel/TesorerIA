import type { ReactNode } from "react";
import { COUNTRIES, type CountryCode } from "../lib/countries";
import { moneyFor } from "../lib/format";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";
import { BigAmount } from "./ui";
import { WeekProgress, WeekRows } from "./week-progress";

export function LiveFundCard({ name, view, m, fundCountry }: { name: ReactNode; view: FundView; m: Messages; fundCountry: CountryCode }) {
  const money = moneyFor(COUNTRIES[fundCountry], m);
  return (
    <section className="grid gap-5 rounded-[28px] bg-primary p-5 text-white lg:p-7">
      <div>
        <p className="text-[15px] font-semibold text-white/85">{m.home.live(name)}</p>
        <p className="money mt-1 text-[length:clamp(48px,15.4vw,60px)] font-extrabold leading-none tracking-[-0.02em] [font-stretch:75%] lg:text-[length:clamp(60px,5.6vw,72px)]">
          <BigAmount text={money(view.balance)} tone="onBrand" />
        </p>
      </div>
      <WeekProgress view={view} m={m} tone="onBrand" />
      {view.rows.length > 0 && (
        <div className="rounded-2xl bg-surface px-4 pb-2 text-ink [&_li:first-child]:border-t-0">
          <WeekRows view={view} m={m} fundCountry={fundCountry} />
        </div>
      )}
    </section>
  );
}
