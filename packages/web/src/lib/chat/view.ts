import { APICallError } from "ai";
import { formatMoney, parseMoneyInChat } from "../format";
import { ALL_DICTIONARIES, type Messages } from "../i18n/messages";
import { MAX_MESSAGE_CHARS } from "./limits";
import type { ChatUIMessage, ProposedExpense } from "./tools";

export type ProposalRules = { agreedExpense: string; leftThisWeek: bigint; votesRequired: number; members: number };

/** The amount is the model's, not a person's: it is read in either language's way. */
export function proposalPreview(input: ProposedExpense, rules: ProposalRules, m: Messages) {
  const amount = parseMoneyInChat(input.amount, m.country);
  return {
    kind: input.kind === "agreed" ? m.expense.agreed(rules.agreedExpense) : m.chat.card.otherExpense,
    amount,
    note: input.note,
    next:
      input.kind === "agreed"
        ? m.chat.card.agreedNext(formatMoney(rules.leftThisWeek, m))
        : m.chat.card.otherNext(rules.votesRequired, rules.members),
  };
}

/** In every language: the route answers in its request's, which isn't always the page's by the time they arrive. */
const OURS = new Set(
  ALL_DICTIONARIES.flatMap((m) => [m.chat.unavailable, m.chat.memberLimit, m.chat.longMessage(MAX_MESSAGE_CHARS), m.chat.badRequest, m.chat.notFound]),
);
const MEMBER_LIMITS = new Set(ALL_DICTIONARIES.map((m) => m.chat.memberLimit));

/** Never a raw error: only the route's own words, from its JSON `error` or a stream error. */
export function chatErrorText(error: unknown, m: Messages): string {
  if (APICallError.isInstance(error)) {
    try {
      const body = JSON.parse(error.responseBody ?? "") as { error?: unknown };
      if (typeof body.error === "string" && body.error !== "") return body.error;
    } catch {
      // Not our JSON: a proxy's page, say.
    }
    return m.chat.unavailable;
  }
  if (error instanceof Error && OURS.has(error.message)) return error.message;
  return m.chat.sendFailed;
}

export function canRetry(text: string): boolean {
  return !MEMBER_LIMITS.has(text);
}

export function remainingText(remaining: number | undefined, m: Messages): string | null {
  if (remaining === undefined || remaining > 5) return null;
  if (remaining === 0) return m.chat.memberLimit;
  return m.chat.remaining(remaining);
}

export function lastRemaining(messages: ChatUIMessage[]): number | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const remaining = messages[i]!.metadata?.remaining;
    if (remaining !== undefined) return remaining;
  }
  return undefined;
}

export function isRefusal(message: ChatUIMessage): boolean {
  const finish = message.metadata?.finish;
  return (finish === "refusal" || finish === "content-filter") && !message.parts.some((part) => part.type === "text" && part.text !== "");
}

const SHOWN_CARD = new Set(["input-available", "output-available", "output-error"]);

/**
 * The route's first chunk makes an empty answer at once: until it has words, a card that says something, or a
 * refusal, the typing row stands for it.
 */
export function isShownAnswer(message: ChatUIMessage): boolean {
  return (
    isRefusal(message) ||
    message.parts.some((part) => (part.type === "text" && part.text !== "") || (part.type === "tool-proposeExpense" && SHOWN_CARD.has(part.state)))
  );
}

/** Not the cards being confirmed (`confirming`): their expense is on its way, and the card answers for itself. */
export function pendingCards(messages: ChatUIMessage[], confirming: ReadonlySet<string> = new Set()): string[] {
  return messages.flatMap((message) =>
    message.parts.flatMap((part) =>
      part.type === "tool-proposeExpense" && part.state === "input-available" && !confirming.has(part.toolCallId) ? [part.toolCallId] : [],
    ),
  );
}

export function waitingForText(messages: ChatUIMessage[], status: string): boolean {
  if (status === "submitted") return true;
  if (status !== "streaming") return false;
  const last = messages.at(-1);
  return last?.role !== "assistant" || !last.parts.some((part) => part.type === "text" && part.text !== "");
}
