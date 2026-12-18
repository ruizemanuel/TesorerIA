import Link from "next/link";
import type { Messages } from "../lib/i18n/messages";
import { AvatarLink } from "./avatar";
import { PanelLink } from "./panel-link";
import { Logo, buttonClass } from "./ui";

function AccountLink({ address, userName, m }: { address: string; userName: string; m: Messages }) {
  return <AvatarLink name={userName} label={m.nav.account} href={`/f/${address}?p=cuenta`} />;
}

export function FundNameRow({ fundName, address, userName, m }: { fundName: string; address: string; userName?: string; m: Messages }) {
  return (
    <div className="flex min-h-11 items-center justify-between">
      <h1 className="text-sm font-semibold text-primary [font-stretch:87%]">{fundName}</h1>
      {/* The circle is 32 px inside a 44 px touch target: pull it out so the circle sits on the 16 px margin. */}
      {userName && (
        <div className="-mr-1.5">
          <AccountLink address={address} userName={userName} m={m} />
        </div>
      )}
    </div>
  );
}

export function MobileBar(props: { fundName: string; address: string; userName?: string; m: Messages }) {
  return (
    <header className="border-b border-line bg-surface lg:hidden">
      <div className="mx-auto max-w-[560px] px-4 py-1.5">
        <FundNameRow {...props} />
      </div>
    </header>
  );
}

export function TopBar({ fundName, address, userName, m }: { fundName: string; address: string; userName?: string; m: Messages }) {
  return (
    <header className="hidden border-b border-line bg-surface lg:block">
      <div className="mx-auto flex max-w-[1180px] items-center justify-between px-7 py-2">
        <Link href="/">
          <Logo />
        </Link>
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold text-primary [font-stretch:87%]">{fundName}</h1>
          {userName && <AccountLink address={address} userName={userName} m={m} />}
        </div>
      </div>
    </header>
  );
}

/** The wrapper hides it, so the button's own display never fights `hidden`. */
export function AgentButton({ address, m }: { address: string; m: Messages }) {
  return (
    <div className="fixed bottom-6 right-6 hidden lg:block">
      <PanelLink href={`/f/${address}?p=agente`} className={buttonClass("primary")}>
        {m.nav.askAgent}
      </PanelLink>
    </div>
  );
}

export function TabBar({ address, active, chat = false, m }: { address: string; active: "inicio" | "movimientos"; chat?: boolean; m: Messages }) {
  const look = (on: boolean) => `grid min-h-11 place-items-center gap-1 text-xs font-semibold ${on ? "text-primary" : "text-muted"}`;
  const icon = (on: boolean) => <span aria-hidden="true" className={`block size-[22px] rounded-[7px] ${on ? "bg-primary" : "bg-line"}`} />;
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? "page" : undefined} className={look(on)}>
      {icon(on)}
      {label}
    </Link>
  );
  return (
    <nav
      aria-label={m.nav.sections}
      className={`fixed inset-x-0 bottom-0 grid ${chat ? "grid-cols-3" : "grid-cols-2"} border-t border-line bg-surface pb-[max(10px,env(safe-area-inset-bottom))] pt-2.5 lg:hidden`}
    >
      {tab(`/f/${address}`, m.nav.home, active === "inicio")}
      {tab(`/f/${address}/movimientos`, m.nav.activity, active === "movimientos")}
      {chat && (
        <PanelLink href={`/f/${address}?p=agente`} className={look(false)}>
          {icon(false)}
          {m.nav.agent}
        </PanelLink>
      )}
    </nav>
  );
}
