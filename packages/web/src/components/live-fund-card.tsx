import type { CSSProperties, ReactNode } from "react";
import { COUNTRIES, type CountryCode } from "../lib/countries";
import { moneyFor } from "../lib/format";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";
import { BigAmount, amountWidth } from "./ui";
import { WeekProgress, WeekRows } from "./week-progress";

export function LiveFundCard({ name, view, m, fundCountry }: { name: ReactNode; view: FundView; m: Messages; fundCountry: CountryCode }) {
  const balance = moneyFor(COUNTRIES[fundCountry], m)(view.balance);
  return (
    <section className="grid gap-5 rounded-[28px] bg-primary p-5 text-white lg:p-7">
      <div className="@container">
        <p className="text-[15px] font-semibold text-white/85">{m.home.live(name)}</p>
        <p
          className="money amount-fit mt-1 font-extrabold leading-none tracking-[-0.02em] [--amount-max:60px] [font-stretch:75%] lg:[--amount-max:clamp(60px,5.6vw,72px)]"
          style={{ "--amount-chars": amountWidth(balance) } as CSSProperties}
        >
          <BigAmount text={balance} tone="onBrand" />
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
