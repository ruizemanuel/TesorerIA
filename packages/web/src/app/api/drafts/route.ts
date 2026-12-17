import { z } from "zod";
import { readDraft } from "../../../lib/checks";
import { COUNTRY_CODES, DEFAULT_COUNTRY } from "../../../lib/countries";
import { offeredNow } from "../../../lib/countries-env";
import { currentUser } from "../../../lib/current-user";
import { getDb } from "../../../lib/db/client";
import { createDraft } from "../../../lib/funds";
import { jsonError, readJson } from "../../../lib/http";
import { messagesOf } from "../../../lib/i18n/request";

// Generous caps: the logic answers with the friendly message (40 letters) well before these.
const Draft = z.object({
  name: z.string().max(200),
  agreedExpense: z.string().max(200),
  weeklyFee: z.string().max(100),
  weeklyCap: z.string().max(100),
  country: z.enum(COUNTRY_CODES).default(DEFAULT_COUNTRY),
});

/**
 * The only place that asks whether this deployment offers the country, so a draft made while it was offered is joined
 * and created after it isn't.
 */
export async function POST(request: Request) {
  const asked = messagesOf(request);
  const user = await currentUser();
  if (user === null) return jsonError(401, asked.errors.logIn);
  const body = await readJson(request, Draft);
  if (!body.ok) return body.response;
  const { country, ...settings } = body.value;
  if (!offeredNow().includes(country)) return jsonError(400, asked.errors.countryNotOffered);
  // The country's form wrote the amounts its way, and checked them against its currency's cap.
  const m = messagesOf(request, country);
  const read = readDraft(settings, m);
  if (!read.ok) return jsonError(400, read.error);
  const result = await createDraft(await getDb(), user.id, read.draft, m);
  return result.ok ? Response.json({ id: result.id }) : jsonError(result.status, result.error);
}
