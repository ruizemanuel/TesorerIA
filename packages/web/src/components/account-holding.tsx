"use client";

import type { Address } from "viem";
import { useAccountBalances } from "../lib/client/account";
import { WARS_SPECK, heldAmounts } from "../lib/format";
import { useMessages } from "../lib/i18n/client";
import { PanelLink } from "./panel-link";
import { buttonClass } from "./ui";

const LOOK_EVERY_MS = 30_000;

export function AccountHolding({ account, currency, dollar }: { account: Address; currency: Address; dollar: Address | null }) {
  const m = useMessages();
  const { balances } = useAccountBalances(account, { currency, dollar }, LOOK_EVERY_MS);
  if (balances === null) return null;
  const amounts = heldAmounts(balances, m);
  if (amounts.length === 0) return null;
  return (
    <p className="mt-1 text-sm text-muted">
      {m.fund.inYourAccount(
        amounts.map((amount, i) => (
          <span key={amount}>
            {i > 0 && ` ${m.fund.and} `}
            <span className="money font-semibold text-ink">{amount}</span>
          </span>
        )),
      )}
      {balances.currency >= WARS_SPECK && (
        <>
          {" "}
          <PanelLink href="?p=pesos" className={buttonClass("link")}>
            {m.fund.cashOut}
          </PanelLink>
        </>
      )}
    </p>
  );
}
