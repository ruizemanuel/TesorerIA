import { MAX_NOTE_LENGTH } from "@tesoreria/agent";
import { InvalidToolInputError, type ModelMessage, NoSuchToolError, type TextStreamPart, convertToModelMessages, toUIMessageStream } from "ai";
import type { Country } from "../countries";
import type { Messages } from "../i18n/messages";
import { CURRENCY_NAMES, type ChatMetadata, type ChatTools, type ChatUIMessage, amountFormats, chatTools } from "./tools";

/** A card the member never answered is left out: an open tool call would fail the call. */
export function toModelMessages(messages: ChatUIMessage[], country: Country): Promise<ModelMessage[]> {
  return convertToModelMessages(messages, { tools: chatTools(country), ignoreIncompleteToolCalls: true });
}

/** Fixed text for each country: the card's own input is never echoed back to the model or to a log. */
export function badCardHint(country: Country): string {
  return `Invalid input: write the amount in ${CURRENCY_NAMES[country.code]}, like ${amountFormats(country)}, above zero, and a note of up to ${MAX_NOTE_LENGTH} characters.`;
}

/**
 * A tool's own error reaches `onError` as a string. Anthropic's message_start, a custom part through the AI Gateway,
 * never goes out: readChatRequest would refuse the member's next message with it.
 */
export function toAnswerStream(stream: ReadableStream<TextStreamPart<ChatTools>>, remaining: number, m: Messages) {
  return toUIMessageStream<ChatTools, ChatUIMessage>({
    stream: stream.pipeThrough(
      new TransformStream<TextStreamPart<ChatTools>, TextStreamPart<ChatTools>>({
        transform: (part, controller) => {
          if (part.type !== "custom") controller.enqueue(part);
        },
      }),
    ),
    tools: chatTools(m.country),
    messageMetadata: ({ part }): ChatMetadata | undefined => {
      if (part.type === "start") return { remaining };
      if (part.type === "finish") return { remaining, finish: part.rawFinishReason === "refusal" ? "refusal" : part.finishReason };
      return undefined;
    },
    onError: (error) =>
      InvalidToolInputError.isInstance(error) || NoSuchToolError.isInstance(error) || typeof error === "string" ? badCardHint(m.country) : m.chat.unavailable,
  });
}
