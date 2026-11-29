import { shortMessage } from "@tesoreria/agent";
import { APICallError, type LanguageModel, type ModelMessage, createUIMessageStreamResponse, streamText } from "ai";
import { type Address, isAddress } from "viem";
import { z } from "zod";
import { fundBrief } from "../../../../../lib/chat/brief";
import { chatCall } from "../../../../../lib/chat/call";
import { toAnswerStream, toModelMessages } from "../../../../../lib/chat/convert";
import { MAX_CHAT_BODY_BYTES } from "../../../../../lib/chat/limits";
import { chatEnabled, chatModel } from "../../../../../lib/chat/model";
import { recordChatUsage, reserveChatMessage } from "../../../../../lib/chat/quota";
import { readChatRequest } from "../../../../../lib/chat/request";
import type { CountryCode } from "../../../../../lib/countries";
import { currentUser } from "../../../../../lib/current-user";
import { getDb } from "../../../../../lib/db/client";
import { env } from "../../../../../lib/env";
import { fundCountryOf } from "../../../../../lib/fund-country";
import { jsonError, readJson } from "../../../../../lib/http";
import { localeOf, messagesOf, requestCountryOf } from "../../../../../lib/i18n/request";
import { type FundScreen, loadFundScreen } from "../../../../../lib/read-fund";

// One answer: a model call or two, well within a minute.
export const maxDuration = 60;

// What DefaultChatTransport sends; its other fields (id, trigger, messageId) are dropped.
const ChatBody = z.object({ messages: z.array(z.unknown()).min(1).max(50) });

/** What an error is, never what it says: a validation error's message carries the model's text (spec, 8.2). */
function describeError(error: unknown): string {
  const name = error instanceof Error ? error.name : "unknown error";
  return APICallError.isInstance(error) && error.statusCode !== undefined ? `${name} ${error.statusCode}` : name;
}

/** A step's tokens added up over the steps, or undefined when none of them reports any. */
function sumTokens(counts: Array<number | undefined>): number | undefined {
  const known = counts.filter((count): count is number => count !== undefined);
  return known.length === 0 ? undefined : known.reduce((total, count) => total + count, 0);
}

/**
 * The country of the fund at `address`, from its row (fundCountryOf: one select), for what the route answers before it
 * has read the fund's screen. Undefined when even that read fails: the route then speaks the request's country, and the
 * screen's own read meets the trouble and says so.
 */
async function countryBeforeTheScreen(address: Address): Promise<CountryCode | undefined> {
  try {
    return await fundCountryOf(await getDb(), address);
  } catch (error) {
    console.error(`The chat could not read the country of fund ${address}: ${shortMessage(error)}`);
    return undefined;
  }
}

/**
 * The chat with the agent (spec, 8.2): one message of a member of a live fund, answered as a stream. It reads the fund
 * and answers in the request's language (spec, 9.3): if the page changes language in the middle of a conversation, the
 * history stays as it was and the next answer comes in the new language. It speaks the fund's country (spec, 6 and
 * 12): from the fund's row once it knows the address is one, and from the fund's screen once it has read it. Before
 * that, and if the row can't be read, the request's. Its language is the one the request picks for that country, the
 * row's or else the request's (localeOf).
 */
export async function POST(request: Request, { params }: { params: Promise<{ address: string }> }) {
  const outside = messagesOf(request);
  const user = await currentUser();
  if (user === null) return jsonError(401, outside.errors.logIn);
  const { address } = await params;
  if (!chatEnabled() || !isAddress(address, { strict: false })) return jsonError(404, outside.chat.notFound);
  const country = (await countryBeforeTheScreen(address)) ?? requestCountryOf(request);
  const locale = localeOf(request, country);
  const beforeScreen = messagesOf(request, country);
  // The cap holds for the bytes actually read, not only for the length the request declares (a chunked body has none).
  const body = await readJson(request, ChatBody, { maxBytes: MAX_CHAT_BODY_BYTES });
  if (!body.ok) return body.response;
  const conversation = await readChatRequest(body.value.messages, beforeScreen);
  if (!conversation.ok) return jsonError(400, conversation.error);

  // Everything that can fail before the model comes before the cap, so a failure costs the member nothing: the
  // brief, the history as the model reads it, and the model itself.
  let screen: FundScreen | null;
  try {
    screen = await loadFundScreen(address, user, { locale });
  } catch (error) {
    console.error(`The chat could not read fund ${address}: ${shortMessage(error)}`);
    return jsonError(503, beforeScreen.chat.unavailable);
  }
  if (screen === null) return jsonError(404, beforeScreen.chat.notFound);
  const m = messagesOf(request, screen.country);
  let messages: ModelMessage[];
  let model: LanguageModel;
  try {
    messages = await toModelMessages(conversation.messages, m.country);
    model = await chatModel(m.country);
  } catch (error) {
    console.error(`The chat could not start for fund ${address}: ${describeError(error)}`);
    return jsonError(503, m.chat.unavailable);
  }

  const db = await getDb();
  const { CHAT_MEMBER_DAILY_LIMIT, CHAT_DAILY_LIMIT } = env();
  const reservation = await reserveChatMessage(db, {
    userId: user.id,
    fundId: screen.fundId,
    memberLimit: CHAT_MEMBER_DAILY_LIMIT,
    globalLimit: CHAT_DAILY_LIMIT,
  });
  if (!reservation.ok) return jsonError(429, reservation.limit === "member" ? m.chat.memberLimit : m.chat.unavailable);

  const result = streamText({
    // The instructions speak the brief's language, `m`'s, picked for the screen's country (`locale` was for the row's).
    ...chatCall({ model, brief: fundBrief(screen, user.name, new Date(), m), locale: m.locale, country: m.country }),
    messages,
    abortSignal: request.signal,
    onEnd: async ({ usage, finishReason, rawFinishReason }) => {
      await recordChatUsage(db, reservation.id, {
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        finish: rawFinishReason === "refusal" ? "refusal" : finishReason,
      });
    },
    // The member left before the end: onEnd doesn't run, so the steps done so far are what the message cost.
    onAbort: async ({ steps }) => {
      await recordChatUsage(db, reservation.id, {
        inputTokens: sumTokens(steps.map((step) => step.usage.inputTokens)),
        outputTokens: sumTokens(steps.map((step) => step.usage.outputTokens)),
        finish: "abort",
      });
    },
    // The model or the gateway failed (a card the model got wrong is no failure: it never gets here). One line, with
    // only what failed; the SDK would log the whole error. It's awaited, so onEnd's write, if any, comes after.
    onError: async ({ error }) => {
      console.error(`The chat failed for fund ${address}: ${describeError(error)}`);
      await recordChatUsage(db, reservation.id, { finish: "error" }).catch(() => {});
    },
  });

  return createUIMessageStreamResponse({ stream: toAnswerStream(result.stream, reservation.remaining, m) });
}
