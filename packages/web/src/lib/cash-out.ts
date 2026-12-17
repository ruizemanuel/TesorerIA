import { CURRENCIES, type Currency, WARS } from "@tesoreria/agent";
import type { Call } from "@tesoreria/wallet";
import { type Address, encodeFunctionData, erc20Abi, getAddress, isAddress, isAddressEqual, zeroAddress } from "viem";
import { plainPesos, rampTokenOf } from "./contribute";
import { WARS_SPECK, amountExamples, formatMoney, parseMoney } from "./format";
import type { Messages } from "./i18n/messages";

export function offRampUrl(currency: Currency, amount?: bigint): string {
  const amountParam = amount !== undefined && amount > 0n ? `&amount=${plainPesos(amount)}` : "";
  return `https://ramp.ripio.com/offramp?country=${currency.country}&chain=42220&token=${rampTokenOf(currency)}${amountParam}`;
}

/** One call, the only way the paymaster sponsors it. */
export function cashOutCalls({ token, to, amount }: { token: Address; to: Address; amount: bigint }): Call[] {
  return [{ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }) }];
}

const OUR_TOKENS: readonly Address[] = CURRENCIES.flatMap((currency) => (currency.dollar === null ? [currency.token] : [currency.token, currency.dollar.token]));

/**
 * The paymaster doesn't look at the destination: this is the only check, for the person's sake. Tokens sent straight
 * to the fund, without contribute, are credited to nobody, and sent to another token's contract they're lost for good.
 * Strict: an address with capitals must carry its checksum, so a mistyped letter shows.
 */
export function cashOutProblem(text: string, { account, fund }: { account: Address; fund: Address }, m: Messages): string | null {
  const address = text.trim();
  if (!isAddress(address, { strict: true }) || isAddressEqual(address, zeroAddress)) return m.cashOut.badAddress;
  if (isAddressEqual(address, account)) return m.cashOut.ownAccount;
  if ([fund, ...OUR_TOKENS].some((ours) => isAddressEqual(address, ours))) return m.cashOut.ours;
  return null;
}

export type CashOutReading = { ok: true; amount: bigint } | { ok: false; error: string };

/**
 * Untouched (`text` null), all the account holds, to its last unit, so no cents are left behind. An amount typed as
 * the field shows all of it is all of it, even when the field rounded it to the cent. Below half a cent there's nothing
 * to pass.
 */
export function readCashOutAmount(text: string | null, held: bigint, m: Messages): CashOutReading {
  if (held < WARS_SPECK) return { ok: false, error: m.cashOut.nothingToPass };
  if (text === null) return { ok: true, amount: held };
  const amount = parseMoney(text, m);
  if (amount === null) return { ok: false, error: m.errors.amountFormat(...amountExamples(m.country.defaults.weeklyFee, m)) };
  if (formatMoney(amount, m) === formatMoney(held, m)) return { ok: true, amount: held };
  if (amount > held) return { ok: false, error: m.cashOut.accountHolds(formatMoney(held, m)) };
  return { ok: true, amount };
}

const ripioKey = (account: Address, currency: Address) => `tesoreria:ripio:${account.toLowerCase()}:${currency.toLowerCase()}`;
/** What the browser kept before there was one address per currency, when wARS was the only one. */
const oldRipioKey = (account: Address) => `tesoreria:ripio:${account.toLowerCase()}`;

/** Reaching it throws where site data is blocked, and in some private windows. */
export function browserStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Only this browser keeps it, never the server. One per currency: the address that sells wARS must never come up
 * prefilled to send another currency to. One kept under the account alone was wARS's, and is read as that and nothing
 * else.
 */
export function rememberedRipioAddress(storage: Pick<Storage, "getItem"> | undefined, account: Address, currency: Address): Address | null {
  let value: string | null;
  try {
    value = storage?.getItem(ripioKey(account, currency)) ?? null;
    if (value === null && currency.toLowerCase() === WARS.toLowerCase()) value = storage?.getItem(oldRipioKey(account)) ?? null;
  } catch {
    return null;
  }
  return value !== null && isAddress(value, { strict: true }) && !isAddressEqual(value, zeroAddress) ? getAddress(value) : null;
}

/** Only after a pass that went well. */
export function rememberRipioAddress(storage: Pick<Storage, "setItem"> | undefined, account: Address, currency: Address, address: Address): void {
  try {
    storage?.setItem(ripioKey(account, currency), address);
  } catch {
    // Full, blocked or private: the field asks again.
  }
}
