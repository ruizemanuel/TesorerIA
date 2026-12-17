import { wordsOf } from "../countries";
import { formatMoney, formatPercent, formatWhen, intlLocale } from "../format";
import type { FundView } from "../fund-view";
import type { Messages } from "../i18n/messages";
import type { FundScreen } from "../read-fund";
import type { TimelineItem } from "../timeline";

export const BRIEF_TAG = "estado_del_fondo";
export const BRIEF_MOVEMENTS = 50;

/**
 * Anyone with the fund's link can write text the brief carries, as a join request's name. On one line, so it can't
 * make up a line of its own; with ‹ › for < >, so it can't close the brief's tag; and with no full address, which the
 * model never reads.
 */
export function briefText(text: string, m: Messages): string {
  // `\s` also matches the no-break space that formatMoney puts in "$ 50": keep it, so amounts read as they do on screen.
  return text
    .replace(/[^\S ]+/g, " ")
    .replaceAll("<", "‹")
    .replaceAll(">", "›")
    .replace(/0x[0-9a-fA-F]{40}/g, m.chat.brief.account)
    .trim();
}

function who(item: TimelineItem, m: Messages): string {
  if (item.actor.kind === "agent") return m.chat.brief.agent;
  if (item.actor.kind === "group") return m.chat.brief.group;
  return item.actor.name;
}

function movement(item: TimelineItem, now: Date, m: Messages): string {
  const when = item.pending ? m.movements.onItsWay : formatWhen(item.at, now, m);
  const why = item.detail ? m.chat.brief.reason(item.detail) : "";
  const voted = item.action?.kind === "vote" && item.action.voted ? m.chat.brief.youVoted : "";
  return `- ${when}. ${briefText(`${who(item, m)}: ${item.text}${why}${voted}`, m)}`;
}

function yours(view: FundView, m: Messages): string[] {
  if (view.me === null) return [];
  const { brief } = m.chat;
  const standing =
    view.me.owed > 0n
      ? brief.owe(formatMoney(view.me.owed, m))
      : view.me.ahead > 0n
        ? brief.upToDateAhead(formatMoney(view.me.ahead, m))
        : brief.upToDate;
  return [brief.situation(standing, formatMoney(view.me.share, m))];
}

/**
 * The same numbers and sentences as the member's screen, so the model can't contradict it. No address goes in it,
 * only names.
 */
export function fundBrief(screen: FundScreen, viewerName: string, now: Date, m: Messages): string {
  const { view, timeline } = screen;
  const { brief } = m.chat;
  const today = new Intl.DateTimeFormat(intlLocale(m), {
    timeZone: m.country.timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  const open = timeline.filter((item) => item.action?.kind === "vote" || item.action?.kind === "execute");
  const shown = timeline.slice(0, BRIEF_MOVEMENTS);
  const movementsTitle =
    timeline.length === 0
      ? brief.noMovements
      : timeline.length > BRIEF_MOVEMENTS
        ? brief.movementsCut(BRIEF_MOVEMENTS, timeline.length)
        : brief.movements;
  const pesos = (units: bigint) => formatMoney(units, m);
  return [
    `<${BRIEF_TAG}>`,
    brief.now(today, String(view.week + 1n), wordsOf(m).timeName),
    `${brief.fund(briefText(view.name, m), pesos(view.balance))}${view.closed ? brief.closed : ""}`,
    brief.rules(
      pesos(view.weeklyFee),
      pesos(view.weeklyCap),
      briefText(view.agreedExpense, m),
      pesos(view.spentThisWeek),
      pesos(view.leftThisWeek),
      view.votesRequired,
      view.rows.length,
    ),
    ...(view.feeBps > 0 ? [brief.fee(formatPercent(view.feeBps, m))] : []),
    brief.speaking(briefText(viewerName, m)),
    ...yours(view, m),
    brief.weekList,
    ...view.rows.map(
      (row) => `${row.position}. ${briefText(row.name, m)}${row.isMe ? m.common.you : ""}: ${row.owed === 0n ? m.week.paid : m.week.owes(pesos(row.owed))}.`,
    ),
    open.length === 0 ? brief.noProposals : brief.proposals,
    ...open.map((item) => movement(item, now, m)),
    movementsTitle,
    ...shown.map((item) => movement(item, now, m)),
    `</${BRIEF_TAG}>`,
  ].join("\n");
}
