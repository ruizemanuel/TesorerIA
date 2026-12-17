import { type CountryCode, PAGE_COUNTRY_HEADER } from "../countries";
import { RefusedError } from "./errors";

async function answer<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as { error?: unknown };
  if (!response.ok) throw new RefusedError(typeof data.error === "string" && data.error ? data.error : { key: "failed" }, response.status);
  return data as T;
}

export type Api = {
  post<T = unknown>(path: string, body?: unknown): Promise<T>;
  del<T = unknown>(path: string): Promise<T>;
  get<T>(path: string): Promise<T>;
};

export function apiFor(country: CountryCode): Api {
  const page = { [PAGE_COUNTRY_HEADER]: country };
  return {
    post: async <T>(path: string, body?: unknown) =>
      answer<T>(await fetch(path, { method: "POST", headers: { "content-type": "application/json", ...page }, body: JSON.stringify(body ?? {}) })),
    del: async <T>(path: string) => answer<T>(await fetch(path, { method: "DELETE", headers: page })),
    get: async <T>(path: string) => answer<T>(await fetch(path, { headers: page })),
  };
}
