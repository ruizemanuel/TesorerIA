import { COUNTRIES, type CountryCode } from "../lib/countries";
import { moneyFor } from "../lib/format";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";

export function HomeRules({ view, m, fundCountry }: { view: FundView; m: Messages; fundCountry: CountryCode }) {
  const r = m.home.rules;
  const contract = (
    <a className="font-semibold text-primary" href={`https://celo.blockscout.com/address/${view.address}`}>
      {r.contractLink}
    </a>
  );
  return (
    <section className="grid gap-6 border-t border-line pt-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:pt-14">
      <h2 className="text-[40px] font-extrabold leading-none tracking-[-0.02em] [font-stretch:75%] lg:text-[56px]">{r.title}</h2>
      <div className="grid gap-3 text-[17px]">
        <p>{r.alone(view.agreedExpense, <span className="money">{moneyFor(COUNTRIES[fundCountry], m)(view.weeklyCap)}</span>)}</p>
        {/* FundView has no member count: the week's list has a row per member. */}
        <p>{r.vote(view.name, view.votesRequired, view.rows.length)}</p>
        <p>{r.money(contract)}</p>
        <p>{r.leaving}</p>
      </div>
    </section>
  );
}
