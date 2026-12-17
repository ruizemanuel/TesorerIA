"use client";

import { type FundVersion, currencyOf, fundV2Abi } from "@tesoreria/agent";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type Address, erc20Abi } from "viem";
import { askAgentToRun } from "../lib/client/agent-run";
import { isOnItsWay, userMessage } from "../lib/client/errors";
import { celoBrowserClient, loadMe, sendCalls } from "../lib/client/wallet";
import {
  MIN_BINANCE_USDT,
  contributeCalls,
  defaultUsdtAmount,
  nextRate,
  rampUrl,
  readUsdtAmount,
  roomUnderCap,
  usdtText,
  usdtToSend,
  usdtWorthText,
  warsField,
  weeklyContribution,
  withFee,
} from "../lib/contribute";
import { wordsOf } from "../lib/countries";
import { USDT_UNIT, formatMoney, formatPercent, formatUsdt, upToCentavo } from "../lib/format";
import { memberFundAbi } from "../lib/fund-abi";
import { useApi, useMessages } from "../lib/i18n/client";
import type { OperationToken } from "../lib/operations";
import { AddressBox } from "./address-box";
import { ContributeAmount } from "./contribute-amount";
import { useRefresh } from "./refresh-provider";
import { Button, ButtonLink } from "./ui";

type Token = OperationToken;
/** `rate` is null only until a first one has been read, and for good in a fund with no dollar. */
type Held = { usdt: bigint; wars: bigint; rate: bigint | null };

const WATCH_EVERY_MS = 10_000;

export function ContributePanel({
  fund,
  version,
  account,
  currency,
  dollar,
  feeBps,
  balance,
  counted,
  balanceCap,
  owed,
  weeklyFee,
  contributionOnItsWay,
}: {
  fund: Address;
  version: FundVersion;
  account: Address;
  currency: Address;
  dollar: Address | null;
  feeBps: number;
  balance: bigint;
  /** What the contract counts toward `balanceCap`. */
  counted: bigint;
  balanceCap: bigint;
  owed: bigint;
  weeklyFee: bigint;
  contributionOnItsWay: boolean;
}) {
  const m = useMessages();
  const api = useApi();
  const words = wordsOf(m);
  const router = useRouter();
  const { refresh } = useRefresh();
  const tokens: readonly Token[] = dollar === null ? ["currency"] : ["dollar", "currency"];
  const [tab, setTab] = useState<Token>(dollar === null ? "currency" : "dollar");
  const [held, setHeld] = useState<Held | null>(null);
  const [lookFailed, setLookFailed] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [typedUsdt, setTypedUsdt] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "signing" | "sending">("idle");
  const [error, setError] = useState("");
  const [sentNow, setSentNow] = useState(false);
  const busy = useRef(false); // A second click lands before the button re-renders as disabled.

  useEffect(() => {
    const client = celoBrowserClient();
    let live = true;
    const rate = () =>
      version === 2
        ? client.readContract({ address: fund, abi: fundV2Abi, functionName: "quoteDollar", args: [10n ** BigInt(currencyOf(currency)!.dollar!.decimals)] })
        : client.readContract({ address: fund, abi: memberFundAbi, functionName: "quoteUsdtInWars", args: [USDT_UNIT] });
    const read = async () => {
      const [usdt, wars, rateNow] = await Promise.all([
        dollar === null ? 0n : client.readContract({ address: dollar, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
        client.readContract({ address: currency, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
        dollar === null ? null : rate().catch(() => null),
      ]);
      if (live) {
        setHeld((previous) => ({ usdt, wars, rate: nextRate(previous?.rate ?? null, rateNow) }));
        setLookFailed(false);
      }
    };
    const look = () =>
      read().catch(() => {
        if (live) setLookFailed(true);
      });
    look();
    const timer = setInterval(look, WATCH_EVERY_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [account, fund, version, currency, dollar]);

  // In pesos, what goes in before the fee; in USDT, no fee, since a version 2 fund counts pending dollars whole.
  const room = roomUnderCap(counted, balanceCap, feeBps);
  const usdtRoom = roomUnderCap(counted, balanceCap, 0);
  const cap = formatMoney(balanceCap, m);
  const target = weeklyContribution({ owed, weeklyFee, room: usdtRoom });
  // Reimbursements land in this same account, so wARS are offered by what the member owes, never by what they hold.
  // In a version 2 fund, what credits the week whole after the fee.
  const wars = warsField(typed, { held: held?.wars ?? 0n, owed, weeklyFee, room, feeBps }, version, balanceCap, m);
  // The fund's rate moves, so the USDT default follows it until the member types.
  const usdtOffer = { held: held?.usdt ?? 0n, rate: held?.rate ?? null, owed, weeklyFee, room: usdtRoom, feeBps };
  const usdtDefault = defaultUsdtAmount(usdtOffer);
  const usdtReading = typedUsdt === null ? ({ ok: true, amount: usdtDefault } as const) : readUsdtAmount(typedUsdt, { ...usdtOffer, cap: balanceCap }, m);
  const toSend = held === null ? null : usdtToSend(usdtOffer);
  const reading = tab === "dollar" ? usdtReading : wars.reading;
  const amount = reading.ok ? reading.amount : 0n;
  // Pesos up to the centavo, as the field shows them: what was typed already is, and a version 2 fee's amount is a fraction over.
  const label = tab === "dollar" ? formatUsdt(amount, m) : formatMoney(upToCentavo(amount), m);
  // Ripio loads what the pesos tab asks.
  const rampAmount = version === 2 ? upToCentavo(withFee(target, feeBps)) : target;
  const usdtNote = held !== null && held.rate !== null && usdtReading.ok ? usdtWorthText(usdtReading.amount, held.rate, target, m) : null;
  const feeNote = feeBps > 0 ? m.contribute.feeNote(formatPercent(feeBps, m)) : null;
  const notes = [tab === "dollar" ? usdtNote : null, feeNote].filter((part) => part !== null);
  const note = notes.length > 0 ? notes.join(" ") : undefined;
  const holding = held === null ? 0n : tab === "dollar" ? held.usdt : held.wars;
  const paidIn = tab === "dollar" ? "usdt" : "wars";
  // Whether the server knows of one (a reopened panel, another tab) or this click just sent one: either way, no second.
  const onItsWay = contributionOnItsWay || sentNow;
  const sendAtLeast = held !== null && held.usdt > 0n ? m.contribute.sendAtLeastMore : m.contribute.sendAtLeast;
  const binanceMinimum = toSend !== null && toSend > 0n && toSend < MIN_BINANCE_USDT ? m.contribute.binanceMinimumLeftover : m.contribute.binanceMinimum;

  async function contribute() {
    if (busy.current || amount === 0n) return;
    busy.current = true;
    setError("");
    try {
      setStep("signing");
      const me = await loadMe(api);
      await sendCalls(api, me, contributeCalls({ fund, version, token: paidIn, amount, currency, dollar }), { kind: "contribute", fund, amount, token: tab }, () =>
        setStep("sending"),
      );
      void askAgentToRun(); // Convert now rather than at the next heartbeat, in either token.
      router.replace(`/f/${fund}?aporte=${balance}`, { scroll: false });
      refresh();
    } catch (caught) {
      setError(userMessage(caught, m));
      setStep("idle");
      if (isOnItsWay(caught)) {
        // It went out and may still land: the button stays off, and the page shows it "en camino" meanwhile.
        setSentNow(true);
        refresh();
      } else {
        busy.current = false;
      }
    }
  }

  return (
    <div className="grid gap-4">
      {tokens.length > 1 && (
        <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-tint p-1" role="tablist">
          {tokens.map((token) => (
            <button
              key={token}
              type="button"
              role="tab"
              aria-selected={tab === token}
              disabled={step !== "idle"}
              onClick={() => setTab(token)}
              className={`min-h-11 rounded-[11px] text-sm font-bold ${tab === token ? "bg-surface text-primary" : "text-muted"}`}
            >
              {token === "dollar" ? m.contribute.haveUsdt : m.contribute.havePesos}
            </button>
          ))}
        </div>
      )}

      <div role={tokens.length > 1 ? "tabpanel" : undefined} className="grid gap-4">
        {tab === "dollar" ? (
          <p>
            {toSend !== null && toSend > 0n
              ? sendAtLeast(<span className="money font-semibold">{formatUsdt(toSend, m)}</span>, <span className="money">{formatMoney(target, m)}</span>)
              : m.contribute.sendUsdt}{" "}
            {binanceMinimum(<span className="money">{formatUsdt(MIN_BINANCE_USDT, m)}</span>)}
          </p>
        ) : (
          <div className="grid gap-2">
            <p>{m.country.ripioApp ? m.contribute.ripioWithdraw(words.token) : m.contribute.rampOnly(words.token)}</p>
            <ButtonLink
              href={rampUrl(account, currencyOf(currency)!, rampAmount)}
              target="_blank"
              rel="noreferrer"
              variant="secondary"
            >
              {m.contribute.loadWithRipio}
            </ButtonLink>
          </div>
        )}

        <AddressBox address={account} />

        <div className="grid gap-2 rounded-[14px] bg-surface p-2">
          {onItsWay ? (
            !sentNow && <p className="p-2 font-semibold">{m.contribute.onItsWay}</p>
          ) : held === null ? (
            <p className="p-2 text-muted">{lookFailed ? m.account.readFailed : m.account.reading}</p>
          ) : holding === 0n ? (
            <p className="p-2 text-muted">{m.contribute.nothingYet}</p>
          ) : room === 0n || (tab === "dollar" && usdtDefault === 0n) ? (
            <p className="p-2 font-semibold text-owe">{m.contribute.capReachedNotice(<span className="money">{cap}</span>)}</p>
          ) : (
            <>
              <ContributeAmount
                label={m.contribute.amountLabel}
                held={m.contribute.youHold(
                  <span className="money font-semibold">{tab === "dollar" ? formatUsdt(held.usdt, m) : formatMoney(held.wars, m)}</span>,
                )}
                token={paidIn}
                value={tab === "dollar" ? (typedUsdt ?? usdtText(usdtDefault, m)) : wars.value}
                problem={reading.ok ? "" : reading.error}
                note={note}
                disabled={step !== "idle"}
                onChange={tab === "dollar" ? setTypedUsdt : setTyped}
                speech={m}
              />
              <Button disabled={step !== "idle" || amount === 0n} onClick={contribute}>
                {step === "signing" ? m.common.confirm : step === "sending" ? m.common.sending : m.contribute.submit(label)}
              </Button>
            </>
          )}
          <p role="alert" className="px-2 text-sm text-owe">
            {error}
          </p>
        </div>
      </div>
    </div>
  );
}
