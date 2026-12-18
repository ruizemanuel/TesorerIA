import { COUNTRIES, type CountryCode } from "../lib/countries";
import { moneyFor } from "../lib/format";
import { countPaid, type FundView } from "../lib/fund-view";
import type { Messages } from "../lib/i18n/messages";
import type { Tone } from "./ui";

export const SEGMENTS_UP_TO = 12;

const FILL = { default: "bg-primary", onBrand: "bg-white" } as const;
const RAIL = { default: "bg-tint", onBrand: "bg-white/25" } as const;

export function ProgressBar({ filled, total, tone = "default" }: { filled: number; total: number; tone?: Tone }) {
  if (total === 0) return null;
  const shown = Math.min(Math.max(filled, 0), total);
  if (total <= SEGMENTS_UP_TO) {
    return (
      <div aria-hidden="true" className="flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} data-segment="" data-filled={i < shown} className={`h-2 flex-1 rounded-full ${i < shown ? FILL[tone] : RAIL[tone]}`} />
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden="true" className={`h-2 overflow-hidden rounded-full ${RAIL[tone]}`}>
      <div className={`h-full rounded-full ${FILL[tone]}`} style={{ width: `${(shown * 100) / total}%` }} />
    </div>
  );
}

export function WeekProgress({ view, m, tone = "default" }: { view: FundView; m: Messages; tone?: Tone }) {
  const members = view.rows.length;
  if (members === 0) return null;
  const paid = countPaid(view.rows);
  return (
    <div className="grid gap-2.5">
      <p className="text-[21px] font-semibold leading-tight [font-stretch:87%]">{m.week.paidCount(paid, members)}</p>
      <ProgressBar filled={paid} total={members} tone={tone} />
    </div>
  );
}

export function WeekRows({
  view,
  justPaid = false,
  m,
  fundCountry,
}: {
  view: FundView;
  justPaid?: boolean;
  m: Messages;
  fundCountry: CountryCode;
}) {
  const money = moneyFor(COUNTRIES[fundCountry], m);
  return (
    <ol className="mt-2">
      {view.rows.map((row) => (
        <li key={row.member} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2.5">
          <span className="money w-6 text-xl font-bold text-num [font-stretch:75%]">{row.position}</span>
          <span className="min-w-20 flex-[1_1_0%] break-words text-[15px] font-semibold">
            <span className={row.isMe ? "marked" : undefined}>
              {row.name}
              {row.isMe ? m.common.you : ""}
            </span>
          </span>
          {row.owed === 0n ? (
            <span
              className={`grid size-[26px] place-items-center rounded-full bg-primary text-sm font-bold text-white ${row.isMe && justPaid ? "check-in" : ""}`}
              role="img"
              aria-label={m.week.paid}
            >
              ✓
            </span>
          ) : (
            <span className="ml-auto text-right text-[13px] font-semibold lining-nums tabular-nums text-owe">{m.week.owes(money(row.owed))}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
