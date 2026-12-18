import { type Address, isAddress, isAddressEqual } from "viem";
import type { Messages } from "./i18n/messages";

export const LAST_FUND_COOKIE = "last_fund";
export const LAST_FUND_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

type FundRow = { id: string; status: "draft" | "deploying" | "live"; address: string | null };

function sameAddress(a: string | null | undefined, b: string): boolean {
  return a != null && isAddress(a, { strict: false }) && isAddress(b, { strict: false }) && isAddressEqual(a, b);
}

export function paidRecently(week: bigint, lastPaidWeek: bigint | null): boolean {
  return lastPaidWeek !== null && lastPaidWeek + 1n >= week;
}

function fundHref(fund: FundRow): string {
  return fund.status === "live" && fund.address !== null ? `/f/${fund.address}` : `/f/borrador/${fund.id}`;
}

/**
 * `requests` is newest first, so an open one goes first. `lastFund` is the cookie as the browser sent it: read, never
 * trusted.
 */
export function homeTarget({
  funds,
  lastFund,
  requests,
}: {
  funds: readonly FundRow[];
  lastFund: string | undefined;
  requests: readonly { inviteCode: string }[];
}): string | null {
  const live = funds.filter((fund) => fund.status === "live" && fund.address !== null);
  const fund = live.find((f) => lastFund !== undefined && sameAddress(f.address, lastFund)) ?? live[0] ?? funds[0];
  if (fund !== undefined) return fundHref(fund);
  const [request] = requests;
  return request === undefined ? null : `/invitacion/${request.inviteCode}`;
}

export type YourFund = { key: string; name: string; href: string | null; tag: "here" | "draft" | "requested" | null };

export function yourFunds({
  funds,
  requests,
  current,
}: {
  funds: readonly (FundRow & { name: string })[];
  requests: readonly { fundId: string; name: string; inviteCode: string }[];
  current: Address;
}): YourFund[] {
  const rows = funds.map((fund): YourFund => {
    if (fund.status !== "live" || fund.address === null) return { key: fund.id, name: fund.name, href: fundHref(fund), tag: "draft" };
    const here = sameAddress(fund.address, current);
    return { key: fund.id, name: fund.name, href: here ? null : fundHref(fund), tag: here ? "here" : null };
  });
  // Right after a vote lets them in, the request can outlive the membership for a moment: the fund is listed already.
  const asked = requests
    .filter((request) => !funds.some((fund) => fund.id === request.fundId))
    .map((request): YourFund => ({ key: `request:${request.fundId}`, name: request.name, href: `/invitacion/${request.inviteCode}`, tag: "requested" }));
  return [...rows, ...asked];
}

export function fundTag(row: YourFund, m: Messages): string | null {
  return row.tag === null ? null : ` · ${m.account.fundTags[row.tag]}`;
}
