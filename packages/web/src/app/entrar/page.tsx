import { shortMessage } from "@tesoreria/agent";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache } from "react";
import { LanguageSwitch } from "../../components/language-switch";
import { LoginButton } from "../../components/login-button";
import { Card } from "../../components/ui";
import type { CountryCode } from "../../lib/countries";
import { currentUser } from "../../lib/current-user";
import { getDb } from "../../lib/db/client";
import { pathCountryOf } from "../../lib/fund-country";
import { LocaleProvider } from "../../lib/i18n/client";
import { sideOf } from "../../lib/i18n/locales";
import { getMessages } from "../../lib/i18n/server";
import { safeNext } from "../../lib/safe-next";
import { fundPageMetadata } from "../../lib/site-metadata";

type Search = { searchParams: Promise<{ next?: string }> };

/**
 * A fund's link sends anyone without a session here, its link preview included. When the database can't say, the page
 * comes up all the same, in the visitor's country.
 */
const leadsToCountry = cache(async (target: string): Promise<CountryCode | undefined> => {
  try {
    return await pathCountryOf(await getDb(), target);
  } catch (error) {
    console.error(`Entrar could not read the country of ${target}: ${shortMessage(error)}`);
    return undefined;
  }
});

export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const country = await leadsToCountry(safeNext((await searchParams).next));
  if (country === undefined) return { title: (await getMessages()).login.title };
  const m = await getMessages(country);
  return fundPageMetadata(m, { title: m.login.title, description: m.meta.description }, await getMessages());
}

export default async function EnterPage({ searchParams }: Search) {
  const { next } = await searchParams;
  const target = safeNext(next);
  if (await currentUser()) redirect(target);
  const country = await leadsToCountry(target);
  const m = await getMessages(country);
  const page = (
    <main lang={country === undefined ? undefined : m.country.htmlLang[sideOf(m.locale)]} className="mx-auto grid max-w-[560px] gap-4 p-4 pt-10">
      <div className="flex items-center justify-between">
        <Link href="/" className="narrow text-[20px] font-extrabold text-primary">
          TesorerIA
        </Link>
        <LanguageSwitch />
      </div>
      <Card className="grid gap-4">
        <h1 className="text-[26px] font-semibold [font-stretch:87%]">{m.login.title}</h1>
        <p className="text-muted">{m.login.lead}</p>
        <LoginButton next={target} />
      </Card>
      <p className="text-sm text-muted">
        {m.login.firstTime(
          <Link className="font-bold text-primary" href="/crear">
            {m.login.createLink}
          </Link>,
        )}
      </p>
    </main>
  );
  return country === undefined ? (
    page
  ) : (
    <LocaleProvider locale={m.locale} country={m.country.code}>
      {page}
    </LocaleProvider>
  );
}
