import type { Messages } from "../lib/i18n/messages";
import { LanguageSwitch } from "./language-switch";
import { ButtonLink, Card, Logo } from "./ui";

/**
 * What a `notFound()` shows, in the words `m` gives: the site's (app/not-found.tsx) in the visitor's country, a fund's
 * (app/f/[address]/not-found.tsx) in the fund's. It never says whether the fund exists, only that this link leads
 * nowhere for them.
 */
export function NotFoundView({ m }: { m: Messages["notFound"] }) {
  return (
    <main className="mx-auto grid max-w-[560px] gap-4 p-4 pt-10">
      <Logo />
      <Card className="grid gap-4">
        <h1 className="text-2xl font-bold [font-stretch:87%]">{m.title}</h1>
        <p className="text-muted">{m.body}</p>
        <ButtonLink href="/">{m.home}</ButtonLink>
      </Card>
      <LanguageSwitch className="justify-end" />
    </main>
  );
}
