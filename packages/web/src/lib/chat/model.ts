import type { LanguageModel } from "ai";
import type { Country } from "../countries";
import { env } from "../env";

export function chatEnabled(): boolean {
  return env().CHAT_MODEL !== undefined;
}

/**
 * A plain model id like "anthropic/claude-sonnet-5.5" goes through the AI Gateway, which authenticates with the
 * deployment's VERCEL_OIDC_TOKEN (or AI_GATEWAY_API_KEY, when set). "mock", the end-to-end test's scripted model, is
 * loaded only when asked for, and only on the fork.
 */
export async function chatModel(country: Country): Promise<LanguageModel> {
  const { CHAT_MODEL } = env();
  if (CHAT_MODEL === undefined) throw new Error("CHAT_MODEL is not set: the chat is off");
  if (CHAT_MODEL === "mock") return (await import("./scripted-model")).scriptedModel(country);
  return CHAT_MODEL;
}
