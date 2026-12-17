import { vi } from "vitest";

/** The key an earlier version remembered the last passkey site under. */
export const SITE_KEY = "tesoreria.passkey-site";

/** A `broken` storage throws, as `localStorage` does in a private window or with blocked site data. */
export function stubLocalStorage(initial: Record<string, string> = {}, broken = false) {
  const items = new Map(Object.entries(initial));
  const fail = () => {
    if (broken) throw new DOMException("blocked", "SecurityError");
  };
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (fail(), items.get(key) ?? null),
    setItem: (key: string, value: string) => (fail(), void items.set(key, value)),
  });
  return items;
}
