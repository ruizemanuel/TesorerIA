import type { z } from "zod";
import { messagesOf } from "./i18n/request";

export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/**
 * Only `application/json` is read: a form posted from another site can't send that type without CORS, and with the
 * lax cookie that is the CSRF defense. A chunked body has no content-length and a header can lie, so with `maxBytes`
 * the text actually read is measured too. The 415, which no person ever sees, stays in technical English.
 */
export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  { maxBytes }: { maxBytes?: number } = {},
): Promise<{ ok: true; value: T } | { ok: false; response: Response }> {
  const m = messagesOf(request);
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
    return { ok: false, response: jsonError(415, "Expected application/json") };
  }
  const tooBig = () => ({ ok: false, response: jsonError(413, m.errors.badRequest) }) as const;
  if (maxBytes !== undefined && Number(request.headers.get("content-length") ?? "0") > maxBytes) return tooBig();
  let body: unknown;
  try {
    if (maxBytes === undefined) {
      body = await request.json();
    } else {
      const text = await request.text();
      if (new TextEncoder().encode(text).length > maxBytes) return tooBig();
      body = JSON.parse(text);
    }
  } catch {
    return { ok: false, response: jsonError(400, m.errors.failed) };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return { ok: false, response: jsonError(400, m.errors.badRequest) };
  return { ok: true, value: parsed.data };
}
