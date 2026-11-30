import { type CountryCode, PAGE_COUNTRY_HEADER } from "../countries";
import { RefusedError } from "./errors";

/** The route's answer; a failure throws with the message the route wrote for people, or the `failed` key when it said none (see `userMessage`), and its status. */
async function answer<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as { error?: unknown };
  if (!response.ok) throw new RefusedError(typeof data.error === "string" && data.error ? data.error : { key: "failed" }, response.status);
  return data as T;
}

/** What the browser asks our routes, for one page. */
export type Api = {
  /** POSTs JSON to one of our routes. */
  post<T = unknown>(path: string, body?: unknown): Promise<T>;
  /** DELETEs one of our routes' resources. */
  del<T = unknown>(path: string): Promise<T>;
  get<T>(path: string): Promise<T>;
};

/**
 * Our routes, asked from a page of `country` (useApi, in the browser): every ask says it (PAGE_COUNTRY_HEADER), so a
 * route that knows no fund answers in that country's language, an expired session included (spec, 6).
 */
export function apiFor(country: CountryCode): Api {
  const page = { [PAGE_COUNTRY_HEADER]: country };
  return {
    post: async <T>(path: string, body?: unknown) =>
      answer<T>(await fetch(path, { method: "POST", headers: { "content-type": "application/json", ...page }, body: JSON.stringify(body ?? {}) })),
    del: async <T>(path: string) => answer<T>(await fetch(path, { method: "DELETE", headers: page })),
    get: async <T>(path: string) => answer<T>(await fetch(path, { headers: page })),
  };
}
