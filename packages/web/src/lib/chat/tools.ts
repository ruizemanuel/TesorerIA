import { MAX_NOTE_LENGTH } from "@tesoreria/agent";
import { type InferUITools, type UIMessage, tool } from "ai";
import { z } from "zod";
import { COUNTRIES, COUNTRY_CODES, type Country, type CountryCode, languagesOf } from "../countries";
import { MAX_PESOS, WARS_UNIT, amountExamples, parseMoneyInChat } from "../format";
import type { Locale } from "../i18n/locales";

const LANGUAGE_NAMES: Record<Locale, string> = { es: "Spanish", pt: "Portuguese", en: "English" };

export const CURRENCY_NAMES: Record<CountryCode, string> = { AR: "pesos", MX: "pesos", BR: "reais", CO: "pesos" };

export function amountFormats(country: Country, quote: (amount: string) => string = (amount) => amount): string {
  const ways = languagesOf(country).map((locale) => {
    const [whole, cents] = amountExamples(45_000n * WARS_UNIT, { locale, country });
    return { locale, said: `${quote(whole)} or ${quote(cents)}` };
  });
  if (ways.every((way) => way.said === ways[0]!.said)) return ways[0]!.said;
  return ways.map((way) => `${way.said} in ${LANGUAGE_NAMES[way.locale]}`).join(", ");
}

/** One tool serves both of the country's languages, so the amount is read in either one's way. */
function inputOf(country: Country) {
  const currency = CURRENCY_NAMES[country.code];
  const money = z
    .string()
    .max(40)
    .refine((text) => {
      const units = parseMoneyInChat(text, country);
      return units !== null && units <= MAX_PESOS;
    }, `Write the amount in ${currency}, like ${amountFormats(country)}`);
  return z.object({
    kind: z.enum(["agreed", "other"]).describe('"agreed" only for the fund\'s agreed expense, named in the brief; "other" for anything else.'),
    amount: money.describe(`The amount in ${currency}, as the member said it: ${amountFormats(country, (amount) => `"${amount}"`)}. Never guessed.`),
    note: z.string().max(MAX_NOTE_LENGTH).describe("A few words on what it was for."),
  });
}
export type ProposedExpense = z.infer<ReturnType<typeof inputOf>>;

const proposeExpenseOutput = z.object({ status: z.string().max(20) });

/**
 * No `execute`: the member confirms the card, which loads the expense through the same route as the Cargar gasto
 * panel. The one who gets paid is always the member of the session, and the card carries no address.
 */
function toolsOf(input: ReturnType<typeof inputOf>) {
  return {
    proposeExpense: tool({
      description:
        "Shows the member a card to load an expense they paid for the group. They confirm it themselves; you load nothing. Use it only once you know the amount and what it was for.",
      inputSchema: input,
      outputSchema: proposeExpenseOutput,
    }),
  };
}
export type ChatTools = ReturnType<typeof toolsOf>;

/**
 * Built once: what the model reads of the tool comes before the instructions in the prompt's cached prefix, so a
 * country's never changes.
 */
const INPUTS = Object.fromEntries(COUNTRY_CODES.map((code) => [code, inputOf(COUNTRIES[code])])) as Record<CountryCode, ReturnType<typeof inputOf>>;
const TOOLS = Object.fromEntries(COUNTRY_CODES.map((code) => [code, toolsOf(INPUTS[code])])) as Record<CountryCode, ChatTools>;

export function proposeExpenseInput(country: Country): ReturnType<typeof inputOf> {
  return INPUTS[country.code];
}

export function chatTools(country: Country): ChatTools {
  return TOOLS[country.code];
}

export type ChatMetadata = { remaining?: number; finish?: string };
export type ChatUIMessage = UIMessage<ChatMetadata, never, InferUITools<ChatTools>>;
