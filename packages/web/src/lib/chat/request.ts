import { type UIMessage, safeValidateUIMessages } from "ai";
import type { Messages } from "../i18n/messages";
import { MAX_HISTORY_CHARS, MAX_HISTORY_MESSAGES, MAX_MESSAGE_CHARS } from "./limits";
import { type ChatUIMessage, chatTools } from "./tools";

export function messageText(message: UIMessage): string {
  return message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
}

/**
 * Fails closed: a plain text part weighs its text, and every other part, a text part that carries provider metadata
 * included, weighs its whole JSON, because whatever the browser puts in a part is forwarded to the model.
 */
export function messageChars(message: UIMessage): number {
  let chars = 0;
  for (const part of message.parts) {
    chars += part.type === "text" && part.providerMetadata === undefined ? part.text.length : JSON.stringify(part).length;
  }
  return chars;
}

/** Whole messages go, so a tool call and its result, which live in the same message, stay together. */
export function trimHistory<M extends UIMessage>(messages: readonly M[]): M[] {
  const kept = messages.slice(-MAX_HISTORY_MESSAGES);
  let total = kept.reduce((sum, message) => sum + messageChars(message), 0);
  while (kept.length > 1 && (total > MAX_HISTORY_CHARS || kept[0]!.role !== "user")) {
    total -= messageChars(kept.shift()!);
  }
  return kept;
}

/**
 * Anthropic needs its signed thinking back along with a tool result, and the card becomes a dynamic-tool part when its
 * input was invalid.
 */
const ASSISTANT_PARTS = new Set<string>(["text", "reasoning", "step-start", "tool-proposeExpense", "dynamic-tool"]);

function hasOnlyAllowedParts(message: UIMessage): boolean {
  if (message.role === "user") return message.parts.every((part) => part.type === "text" && part.providerMetadata === undefined);
  return message.parts.every((part) => ASSISTANT_PARTS.has(part.type));
}

export type ChatRequest = { ok: true; messages: ChatUIMessage[] } | { ok: false; error: string };

export async function readChatRequest(messages: unknown, m: Messages): Promise<ChatRequest> {
  const validated = await safeValidateUIMessages<ChatUIMessage>({ messages, tools: chatTools(m.country) });
  if (!validated.success) return { ok: false, error: m.chat.badRequest };
  const all = validated.data;
  if (all.some((message) => message.role === "system" || !hasOnlyAllowedParts(message))) return { ok: false, error: m.chat.badRequest };
  const last = all.at(-1);
  const text = last === undefined ? "" : messageText(last);
  if (last?.role !== "user" || text.trim() === "") return { ok: false, error: m.chat.badRequest };
  // The raw text is measured, not the trimmed one: the whole message reaches the model, padding included.
  if ([...text].length > MAX_MESSAGE_CHARS) return { ok: false, error: m.chat.longMessage(MAX_MESSAGE_CHARS) };
  return { ok: true, messages: trimHistory(all) };
}
