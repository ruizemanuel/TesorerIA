import type { CountryCode } from "../lib/countries";
import type { FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";
import { LiveFundCard } from "./live-fund-card";
import { ButtonLink } from "./ui";

export function HomeHero({ m, live }: { m: Messages; live: { view: FundView; country: CountryCode } | null }) {
  return (
    <div className={`grid gap-8 ${live ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-14" : ""}`}>
      <div className="grid gap-6">
        <h1 className="text-[length:clamp(44px,16.5vw,68px)] font-extrabold leading-[1.02] tracking-[-0.02em] [font-stretch:75%] lg:text-[length:clamp(88px,9.2vw,120px)]">
          {m.home.title}
        </h1>
        <p className="max-w-[46ch] text-[17px] text-muted lg:text-xl">{m.home.lead}</p>
        <div className="grid gap-2 lg:flex lg:flex-wrap lg:items-center lg:gap-3">
          <div className="grid grid-cols-2 gap-2 lg:flex lg:gap-3">
            <ButtonLink href="/crear">{m.home.create}</ButtonLink>
            {live ? (
              <ButtonLink href={`/f/${live.view.address}/publico`} variant="secondary">
                {m.home.seeReal}
              </ButtonLink>
            ) : (
              <ButtonLink href="/entrar" variant="secondary">
                {m.home.logIn}
              </ButtonLink>
            )}
          </div>
          {live && (
            <ButtonLink href="/entrar" variant="link" className="justify-self-start lg:ml-2">
              {m.home.haveFund}
            </ButtonLink>
          )}
        </div>
      </div>
      {live && <LiveFundCard name={live.view.name} view={live.view} m={m} fundCountry={live.country} />}
    </div>
  );
}
