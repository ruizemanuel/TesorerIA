import { type LanguageModel, type SystemModelMessage, isStepCount } from "ai";
import type { Country } from "../countries";
import type { Locale } from "../i18n/locales";
import { chatInstructions } from "./instructions";
import { CHAT_MAX_OUTPUT_TOKENS, CHAT_MAX_STEPS } from "./limits";
import { chatTools } from "./tools";

/**
 * The fixed instructions go first, marked for Anthropic's cache, and the brief after them. Effort is set on Anthropic's
 * own options, where it leaves the thinking's display at "omitted", so no reasoning text reaches the browser.
 */
export function chatCall({ model, brief, locale, country }: { model: LanguageModel; brief: string; locale: Locale; country: Country }) {
  const instructions: SystemModelMessage[] = [
    { role: "system", content: chatInstructions(locale, country), providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } },
    { role: "system", content: brief },
  ];
  return {
    model,
    instructions,
    tools: chatTools(country),
    maxOutputTokens: CHAT_MAX_OUTPUT_TOKENS,
    stopWhen: isStepCount(CHAT_MAX_STEPS),
    providerOptions: { anthropic: { effort: "low" } },
  };
}
