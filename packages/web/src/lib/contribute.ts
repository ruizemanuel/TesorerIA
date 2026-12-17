import { type Currency, type FundVersion, fundV2Abi } from "@tesoreria/agent";
import type { Call } from "@tesoreria/wallet";
import { type Address, encodeFunctionData, erc20Abi } from "viem";
import type { Speech } from "./countries";
import {
  MAX_PESOS,
  USDT_UNIT,
  amountExamples,
  downToCentavo,
  formatAmount,
  formatMoney,
  formatUsdt,
  formatUsdtAmount,
  parseMoney,
  parseUsdt,
  upToCentavo,
} from "./format";
import { memberFundAbi } from "./fund-abi";
import type { Messages } from "./i18n/messages";

/** Binance's minimum USDT withdrawal on Celo. */
export const MIN_BINANCE_USDT = 5_000_000n;

export function contributeCalls({
  fund,
  version,
  token,
  amount,
  currency,
  dollar,
}: {
  fund: Address;
  version: FundVersion;
  token: "wars" | "usdt";
  amount: bigint;
  currency: Address;
  dollar: Address | null;
}): Call[] {
  const paid = token === "usdt" ? dollar : currency;
  if (paid === null) throw new Error(`Fund ${fund} takes no dollar`);
  const contribute =
    version === 2
      ? encodeFunctionData({ abi: fundV2Abi, functionName: token === "usdt" ? "contributeDollar" : "contribute", args: [amount] })
      : encodeFunctionData({ abi: memberFundAbi, functionName: token === "usdt" ? "contributeUsdt" : "contributeWars", args: [amount] });
  return [
    { to: paid, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [fund, amount] }) },
    { to: fund, data: contribute },
  ];
}

/** Pesos as Ripio's form reads them: "10000", or "10000.5" with cents. */
export function plainPesos(units: bigint): string {
  const cents = units / 10n ** 16n;
  const rest = cents % 100n;
  return `${cents / 100n}${rest === 0n ? "" : `.${rest.toString().padStart(2, "0").replace(/0$/, "")}`}`;
}

export function rampTokenOf(currency: Currency): string {
  if (currency.rampToken === null) throw new Error(`Ripio's ramp doesn't serve ${currency.symbol}`);
  return currency.rampToken;
}

export function rampUrl(account: Address, currency: Currency, amount?: bigint): string {
  const amountParam = amount !== undefined && amount > 0n ? `&amount=${plainPesos(amount)}` : "";
  return `https://ramp.ripio.com/?country=${currency.country}&chain=42220&token=${rampTokenOf(currency)}${amountParam}&address=${account}`;
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const BPS = 10_000n;
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

/** FundV2.contribute credits what arrives less floor(x × feeBps / BPS), so this credits `net`, or a wei more. */
export function withFee(net: bigint, feeBps: number): bigint {
  return ceilDiv(net * BPS, BPS - BigInt(feeBps));
}

/**
 * Grossed up by the fee each contribution leaves, and rounded down, so that with its fee off it never passes the cap.
 * A version 2 fund counts dollars whole while they wait, so their room has no fee.
 */
export function roomUnderCap(counted: bigint, cap: bigint, feeBps: number): bigint {
  return cap > counted ? ((cap - counted) * BPS) / (BPS - BigInt(feeBps)) : 0n;
}

export function fitUnderCap(held: bigint, heldValue: bigint | null, room: bigint | null): bigint {
  if (room === null || heldValue === null || heldValue <= room) return held;
  return (held * room) / heldValue;
}

export function weeklyContribution({ owed, weeklyFee, room }: { owed: bigint; weeklyFee: bigint; room: bigint | null }): bigint {
  const due = owed > 0n ? owed : weeklyFee;
  return room === null ? due : min(due, room);
}

/** `room` is what goes in before the fund's cap, with the fee (roomUnderCap). */
export type WarsOffer = { held: bigint; owed: bigint; weeklyFee: bigint; room: bigint | null; feeBps?: number };

const askedWars = ({ owed, weeklyFee, feeBps = 0 }: WarsOffer) => withFee(weeklyContribution({ owed, weeklyFee, room: null }), feeBps);

/**
 * Never the whole balance: reimbursements land in the same account, so someone just paid back would otherwise put it
 * all back in.
 */
export function defaultWarsAmount(offer: WarsOffer): bigint {
  const asked = askedWars(offer);
  return min(offer.held, offer.room === null ? asked : min(asked, offer.room));
}

export function moneyText(units: bigint, speech: Speech): string {
  return formatAmount(units, speech);
}

export type PesosReading = { ok: true; amount: bigint } | { ok: false; error: string };

function overCap(room: bigint, roomText: string, cap: bigint, m: Messages): string {
  const capText = formatMoney(cap, m);
  return room === 0n ? m.contribute.capReached(capText) : m.contribute.roomLeft(roomText, capText);
}

export function readPesosAmount(
  text: string,
  { held, room, cap }: { held: bigint; room: bigint | null; cap: bigint },
  m: Messages,
): PesosReading {
  const amount = parseMoney(text, m);
  if (amount === null) return { ok: false, error: m.errors.amountFormat(...amountExamples(m.country.defaults.weeklyFee, m)) };
  if (amount > MAX_PESOS) return { ok: false, error: m.errors.amountTooBig(formatMoney(MAX_PESOS, m)) };
  if (amount > held) return { ok: false, error: m.contribute.accountHolds(formatMoney(held, m)) };
  if (room !== null && amount > room) return { ok: false, error: overCap(room, formatMoney(room, m), cap, m) };
  return { ok: true, amount };
}

/**
 * Untouched, a version 2 fund sends the fee's amount exact and shows it up to the centavo, as the button says it: what
 * it shows is a fraction of a centavo over it. When the cap or the account limits the default instead, it shows and
 * sends it down to the centavo: what was shown reads back, and what fits under the cap is never refused.
 */
export function warsField(
  typed: string | null,
  offer: WarsOffer,
  version: FundVersion,
  cap: bigint,
  m: Messages,
): { value: string; reading: PesosReading } {
  const offered = defaultWarsAmount(offer);
  if (typed === null && version === 2) {
    if (offered === askedWars(offer)) return { value: moneyText(upToCentavo(offered), m), reading: { ok: true, amount: offered } };
    const amount = downToCentavo(offered);
    return { value: moneyText(amount, m), reading: { ok: true, amount } };
  }
  const value = typed ?? moneyText(offered, m);
  return { value, reading: readPesosAmount(value, { held: offer.held, room: offer.room, cap }, m) };
}

/**
 * Added to the USDT that covers an amount of pesos, so a small move of the fund's average price before it lands, and
 * what converting it loses, still cover it: the worst of 37 conversions measured on 16/11/2026 lost 0,24 %. What the
 * conversion gets over the fee counts as paid ahead for the next week, so the margin costs no one anything.
 */
export const USDT_MARGIN_BPS = 30n;
const USDT_CENT = 10_000n;

const centUp = (units: bigint) => ceilDiv(units, USDT_CENT) * USDT_CENT;
const centDown = (units: bigint) => (units / USDT_CENT) * USDT_CENT;

/** `rate` is the fund's quoteUsdtInWars for one USDT. */
export function usdtWorth(usdt: bigint, rate: bigint): bigint {
  return (usdt * rate) / USDT_UNIT;
}

export function usdtFor(pesos: bigint, rate: bigint, marginBps: bigint = USDT_MARGIN_BPS): bigint {
  return centUp(ceilDiv(pesos * (BPS + marginBps) * USDT_UNIT, rate * BPS));
}

/** A version 2 fund adds its fee to USDT_MARGIN_BPS, on the week's own pesos, so the fee is asked once. */
const marginOf = (feeBps = 0) => USDT_MARGIN_BPS + BigInt(feeBps);

/**
 * A rate of zero is no price. A blip must not turn what Aportar offers from "just enough" into "all you hold" until
 * the next look.
 */
export function nextRate(previous: bigint | null, fresh: bigint | null): bigint | null {
  return fresh !== null && fresh > 0n ? fresh : previous;
}

/** `room` is in pesos at the fund's rate, with no fee: a version 2 fund counts pending dollars whole toward its cap. */
export type UsdtOffer = { held: bigint; rate: bigint | null; owed: bigint; weeklyFee: bigint; room: bigint | null; feeBps?: number };

/**
 * When the cap is what limits it, to the cent below what fits: that is what the field shows and what readUsdtAmount
 * takes, and it leaves up to a cent for the fund's rate to rise before it lands.
 */
export function defaultUsdtAmount({ held, rate, owed, weeklyFee, room, feeBps }: UsdtOffer): bigint {
  if (rate === null) return held;
  const fits = fitUnderCap(held, usdtWorth(held, rate), room);
  const underCap = fits < held ? centDown(fits) : held; // `fits` is less than `held` only when the cap binds.
  return min(usdtFor(weeklyContribution({ owed, weeklyFee, room }), rate, marginOf(feeBps)), underCap);
}

export function usdtToSend({ held, rate, owed, weeklyFee, room, feeBps }: UsdtOffer): bigint | null {
  if (rate === null) return null;
  const needed = usdtFor(weeklyContribution({ owed, weeklyFee, room }), rate, marginOf(feeBps));
  return needed > held ? centUp(needed - held) : 0n;
}

export function usdtText(units: bigint, speech: Speech): string {
  return formatUsdtAmount(units, speech);
}

export type UsdtReading = { ok: true; amount: bigint } | { ok: false; error: string };

export function readUsdtAmount(
  text: string,
  { held, rate, room, cap }: { held: bigint; rate: bigint | null; room: bigint | null; cap: bigint },
  m: Messages,
): UsdtReading {
  const amount = parseUsdt(text, m);
  if (amount === null) return { ok: false, error: m.contribute.usdtFormat };
  if (amount > held) return { ok: false, error: m.contribute.accountHolds(formatUsdt(held, m)) };
  if (rate !== null && room !== null && usdtWorth(amount, rate) > room) {
    const fits = formatUsdt(centDown(fitUnderCap(held, usdtWorth(held, rate), room)), m);
    return { ok: false, error: overCap(room, fits, cap, m) };
  }
  return { ok: true, amount };
}

/** Up to 1 % and a cent over `target` is the margin's doing, and still reads as covering it. */
export function usdtWorthText(amount: bigint, rate: bigint, target: bigint, m: Messages): string {
  const worth = usdtWorth(amount, rate);
  return worth >= target && worth - target <= target / 100n + usdtWorth(USDT_CENT, rate)
    ? m.contribute.covers(formatMoney(target, m))
    : m.contribute.worth(formatMoney(worth, m));
}
