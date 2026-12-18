import { shortMessage } from "@tesoreria/agent";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAddress } from "viem";
import { HomeHero } from "../components/home-hero";
import { HomeJudges } from "../components/home-judges";
import { HomeRules } from "../components/home-rules";
import { LanguageSwitch } from "../components/language-switch";
import { Logo } from "../components/ui";
import { currentUser } from "../lib/current-user";
import { getDb } from "../lib/db/client";
import { env } from "../lib/env";
import { getFundCountry } from "../lib/fund-country";
import { fundsOf } from "../lib/funds";
import { LAST_FUND_COOKIE, homeTarget } from "../lib/home";
import { getLocale, getMessages } from "../lib/i18n/server";
import { requestsOf } from "../lib/join-requests";
import { loadPublicFundScreen } from "../lib/read-fund";

/** A settings or chain problem never takes the portada down, but it goes to the logs. */
async function liveFund(address: string) {
  try {
    const fund = getAddress(address);
    return await loadPublicFundScreen(fund, await getLocale(await getFundCountry(fund)));
  } catch (error) {
    console.error(`The portada could not read the public fund: ${shortMessage(error)}`);
    return null;
  }
}

export default async function Home() {
  await connection(); // It depends on who's asking and reads the chain, so it's never prerendered at build time.
  const m = await getMessages();
  const user = await currentUser();
  if (user) {
    const db = await getDb();
    // Expired requests too, while a proposal made in time could still carry them in.
    const [funds, requests] = await Promise.all([fundsOf(db, user.id), requestsOf(db, user.id, { withinReach: true })]);
    const target = homeTarget({ funds, lastFund: (await cookies()).get(LAST_FUND_COOKIE)?.value, requests });
    if (target !== null) redirect(target);
  }
  const publicFund = env().PUBLIC_FUND;
  const real = publicFund ? await liveFund(publicFund) : null;

  return (
    <main className="mx-auto grid max-w-[560px] gap-12 p-4 pt-8 lg:max-w-[1240px] lg:gap-16 lg:p-7 lg:pt-10">
      <div className="grid gap-8 lg:gap-14">
        <div className="flex items-center justify-between">
          <Logo />
          <LanguageSwitch />
        </div>
        <HomeHero m={m} real={real === null ? null : { view: real.view, country: real.country, lastPaidWeek: real.lastPaidWeek }} />
      </div>
      <section className="grid gap-8 border-t border-line pt-10 lg:pt-14">
        <h2 className="text-[40px] font-extrabold leading-none tracking-[-0.02em] [font-stretch:75%] lg:text-[56px]">{m.home.howItWorks}</h2>
        <ol className="grid gap-6 lg:grid-cols-3 lg:gap-10">
          {m.home.steps(m.country.currency.dollar !== null).map((step, i) => (
            <li key={step} className="flex gap-4 lg:grid lg:gap-3">
              <span className="w-7 flex-none text-[40px] font-extrabold leading-none text-primary [font-stretch:75%] lg:w-auto lg:text-[72px]">
                {i + 1}
              </span>
              <span className="text-[17px]">{step}</span>
            </li>
          ))}
        </ol>
      </section>
      {real && <HomeRules view={real.view} m={m} fundCountry={real.country} />}
      <HomeJudges m={m} />
    </main>
  );
}
