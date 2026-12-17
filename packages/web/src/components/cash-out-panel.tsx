"use client";

import { currencyOf } from "@tesoreria/agent";
import { useEffect, useRef, useState } from "react";
import { type Address, getAddress } from "viem";
import { ACCOUNT_CHANGED } from "../lib/account-reader";
import { browserStorage, cashOutCalls, cashOutProblem, offRampUrl, readCashOutAmount, rememberRipioAddress, rememberedRipioAddress } from "../lib/cash-out";
import { useAccountBalances } from "../lib/client/account";
import { isOnItsWay, userMessage } from "../lib/client/errors";
import { loadMe, sendCalls } from "../lib/client/wallet";
import { moneyText } from "../lib/contribute";
import { wordsOf } from "../lib/countries";
import { WARS_SPECK, formatMoney } from "../lib/format";
import { useApi, useMessages } from "../lib/i18n/client";
import { NetworkWarning } from "./address-box";
import { AmountField } from "./amount-field";
import { useRefresh } from "./refresh-provider";
import { Button, ButtonLink, FIELD } from "./ui";

const LOOK_EVERY_MS = 10_000;
const ADDRESS = "narrow break-all rounded-[14px] bg-surface p-3 text-center text-[15px] font-semibold [font-variant-numeric:lining-nums_tabular-nums]";

export function CashOutPanel({
  fund,
  account,
  currency,
  dollar,
  cashOutOnItsWay,
}: {
  fund: Address;
  account: Address;
  currency: Address;
  dollar: Address | null;
  cashOutOnItsWay: boolean;
}) {
  const m = useMessages();
  const api = useApi();
  const words = wordsOf(m);
  const { refresh } = useRefresh();
  // `changing`: right after a pass, until the account is read again, the balances are the old ones.
  const { balances, failed, changing } = useAccountBalances(account, { currency, dollar }, LOOK_EVERY_MS);
  // Undefined until this browser was asked, after the first render: the server can't know it.
  const [saved, setSaved] = useState<Address | null | undefined>(undefined);
  const [editingAddress, setEditingAddress] = useState(false);
  const [pasted, setPasted] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "signing" | "sending">("idle");
  const [error, setError] = useState("");
  const [passed, setPassed] = useState<bigint | null>(null);
  const [sentNow, setSentNow] = useState(false);
  const busy = useRef(false); // A second click lands before the button re-renders as disabled.

  useEffect(() => setSaved(rememberedRipioAddress(browserStorage(), account, currency)), [account, currency]);

  const asking = saved === null || editingAddress;
  const destination = asking ? pasted.trim() : (saved ?? "");
  const addressProblem = destination === "" ? null : cashOutProblem(destination, { account, fund }, m);
  const fresh = balances !== null && !changing ? balances : null;
  const reading = fresh === null ? null : readCashOutAmount(typed, fresh.currency, m);
  const onItsWay = cashOutOnItsWay || sentNow;
  const amount = reading?.ok ? reading.amount : null;
  const ready = step === "idle" && !onItsWay && amount !== null && destination !== "" && addressProblem === null;

  async function cashOut() {
    if (busy.current || !ready || amount === null) return;
    busy.current = true;
    setError("");
    try {
      setStep("signing");
      const me = await loadMe(api);
      const to = getAddress(destination);
      const result = await sendCalls(api, me, cashOutCalls({ token: currency, to, amount }), { kind: "cash-out", amount, token: "currency" }, () => setStep("sending"));
      rememberRipioAddress(browserStorage(), account, currency, to);
      setSaved(to);
      setEditingAddress(false);
      setPasted("");
      setTyped(null);
      setPassed(amount);
      // The account is read again once the node has the pass's block. The hook marks the balances as old in the same
      // batch that ends this step, so no render offers them again.
      window.dispatchEvent(new CustomEvent(ACCOUNT_CHANGED, { detail: result.blockNumber ?? undefined }));
      setStep("idle");
      busy.current = false;
    } catch (caught) {
      setError(userMessage(caught, m));
      setStep("idle");
      if (isOnItsWay(caught)) {
        setSentNow(true); // It went out and may still land: no second one.
        refresh();
      } else {
        busy.current = false;
      }
    }
  }

  return (
    <div className="grid gap-4">
      {passed !== null && (
        <p role="status" className="rounded-[14px] bg-surface p-4 font-semibold">
          {m.cashOut.passed(<span className="money">{formatMoney(passed, m)}</span>, m.country.ripioApp)}
        </p>
      )}

      {/* Ripio's own sale, with or without a remembered address: the remembered one may be the app's. */}
      {saved !== undefined && (
        <div className="grid gap-3">
          <p>{asking ? m.cashOut.sellIntro(words.bankAccount) : m.cashOut.sellIntroSaved}</p>
          <ButtonLink href={offRampUrl(currencyOf(currency)!, amount ?? undefined)} target="_blank" rel="noreferrer" variant="secondary">
            {m.cashOut.sellWithRipio}
          </ButtonLink>
        </div>
      )}

      {saved === undefined ? null : asking ? (
        <div className="grid gap-3">
          {m.country.ripioApp && <p>{m.cashOut.depositInstructions(words.token)}</p>}
          <NetworkWarning />
          <label className="grid gap-1">
            <span className="font-semibold">{m.cashOut.addressLabel}</span>
            <input
              className={`${FIELD} narrow`}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={pasted}
              disabled={step !== "idle"}
              aria-invalid={addressProblem !== null}
              aria-describedby="address-problem"
              onChange={(event) => setPasted(event.target.value)}
            />
          </label>
          <p id="address-problem" role="alert" className="min-h-5 text-sm text-owe">
            {addressProblem ?? ""}
          </p>
        </div>
      ) : (
        <div className="grid gap-2">
          <p>{m.cashOut.savedAddress}</p>
          <p className={ADDRESS}>{saved}</p>
          {addressProblem !== null && (
            <p role="alert" className="text-sm text-owe">
              {addressProblem}
            </p>
          )}
          <Button variant="link" disabled={step !== "idle"} onClick={() => setEditingAddress(true)}>
            {m.cashOut.change}
          </Button>
        </div>
      )}

      <div className="grid gap-3 rounded-[14px] bg-surface p-4">
        {onItsWay ? (
          !sentNow && <p className="font-semibold">{m.cashOut.onItsWay}</p>
        ) : fresh === null ? (
          <p className="text-muted">{failed ? m.account.readFailed : m.account.reading}</p>
        ) : fresh.currency < WARS_SPECK ? (
          <p className="text-muted">{m.cashOut.nothingToPass}</p>
        ) : (
          <>
            <p>{m.account.youHave(<span className="money font-semibold">{formatMoney(fresh.currency, m)}</span>)}</p>
            <AmountField
              label={m.cashOut.amountLabel}
              value={typed ?? moneyText(fresh.currency, m)}
              problem={reading?.ok === false ? reading.error : ""}
              disabled={step !== "idle"}
              onChange={setTyped}
            />
            <Button disabled={!ready} onClick={cashOut}>
              {step === "signing"
                ? m.common.confirm
                : step === "sending"
                  ? m.common.sending
                  : amount === null
                    ? m.cashOut.submit
                    : m.cashOut.submitAmount(formatMoney(amount, m))}
            </Button>
          </>
        )}
        <p role="alert" className="text-sm text-owe">
          {error}
        </p>
      </div>
    </div>
  );
}
