import { shortMessage } from "@tesoreria/agent";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAddress } from "viem";
import { HomeJudges } from "../components/home-judges";
import { HomeRules } from "../components/home-rules";
import { LanguageSwitch } from "../components/language-switch";
import { ButtonLink, Card, Logo } from "../components/ui";
import { WeekList } from "../components/week-list";
import { currentUser } from "../lib/current-user";
import { getDb } from "../lib/db/client";
import { env } from "../lib/env";
import { getFundCountry } from "../lib/fund-country";
import { fundsOf } from "../lib/funds";
import { LAST_FUND_COOKIE, homeTarget } from "../lib/home";
import { getLocale, getMessages } from "../lib/i18n/server";
import { requestsOf } from "../lib/join-requests";
import { loadPublicFundScreen } from "../lib/read-fund";

/**
 * The real group's fund for the portada, or null: a settings or chain problem never takes the portada down, but it
 * goes to the logs, so a portada without its live week doesn't go unnoticed. It's read in the language the request
 * picks for the fund's country, as its public view reads it: the portada shows only its view and its country.
 */
async function liveFund(address: string) {
  try {
    const fund = getAddress(address);
    return await loadPublicFundScreen(fund, await getLocale(await getFundCountry(fund)));
  } catch (error) {
    console.error(`The portada could not read the public fund: ${shortMessage(error)}`);
    return null;
  }
}

/** The portada (spec, 9.2): what it is, the real group's week and rules live, and the links for the judges. */
export default async function Home() {
  await connection(); // it depends on who's asking and reads the chain, so it's never prerendered at build time
  const m = await getMessages();
  const user = await currentUser();
  if (user) {
    const db = await getDb();
    // Expired requests too, while a proposal made in time could still carry them in: the invitation admits them, or offers to ask again.
    const [funds, requests] = await Promise.all([fundsOf(db, user.id), requestsOf(db, user.id, { withinReach: true })]);
    const target = homeTarget({ funds, lastFund: (await cookies()).get(LAST_FUND_COOKIE)?.value, requests });
    if (target !== null) redirect(target);
  }
  const publicFund = env().PUBLIC_FUND;
  // Without the live list it's the same page, with "Entrar" in the place of "Ver un fondo real".
  const real = publicFund ? await liveFund(publicFund) : null;

  return (
    <main className="mx-auto grid max-w-[560px] gap-8 p-4 pt-8 lg:max-w-[1120px] lg:p-7 lg:pt-12">
      <div className="grid gap-5">
        <div className="flex items-center justify-between">
          <Logo />
          <LanguageSwitch />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-10">
          <div className="grid gap-5">
            <h1 className="narrow text-[44px] font-bold leading-[1.05] lg:text-[56px]">{m.home.title}</h1>
            <p className="max-w-[46ch] text-[17px] text-muted">{m.home.lead}</p>
            <div className="grid max-w-[420px] grid-cols-2 gap-2">
              <ButtonLink href="/crear">{m.home.create}</ButtonLink>
              {real ? (
                <ButtonLink href={`/f/${real.view.address}/publico`} variant="secondary">
                  {m.home.seeReal}
                </ButtonLink>
              ) : (
                <ButtonLink href="/entrar" variant="secondary">
                  {m.home.logIn}
                </ButtonLink>
              )}
            </div>
            {real && (
              <ButtonLink href="/entrar" variant="link" className="justify-self-start">
                {m.home.haveFund}
              </ButtonLink>
            )}
          </div>
          {real && (
            <div className="grid gap-2">
              <p className="text-sm text-muted">{m.home.live(<span className="font-semibold text-ink">{real.view.name}</span>)}</p>
              <WeekList view={real.view} m={m} fundCountry={real.country} />
            </div>
          )}
        </div>
      </div>
      <Card className="grid gap-3">
        <h2 className="text-lg font-bold [font-stretch:87%]">{m.home.howItWorks}</h2>
        <ol className="grid gap-2">
          {m.home.steps(m.country.currency.dollar !== null).map((step, i) => (
            <li key={step} className="flex gap-3">
              <span className="w-6 text-xl font-bold text-num [font-stretch:75%]">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </Card>
      {real && <HomeRules view={real.view} m={m} fundCountry={real.country} />}
      <HomeJudges m={m} />
    </main>
  );
}
