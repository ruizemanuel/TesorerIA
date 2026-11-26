import type * as Agent from "@tesoreria/agent";

/**
 * The agent's module as it is, except that in its `CURRENCIES` export wMXN's `offered` is false while `mexicoOff()` says
 * so (`currencyOf`, and `COUNTRIES.MX.currency` built from it, keep the real entry: the web reads `offered` only from
 * `CURRENCIES`, in offeredCountries). For the tests of what
 * the web does with a country it has a table for but doesn't offer (spec of Mexico, 13). Since Mexico was turned on
 * (26/11/2026) no such country is left, and EXTRA_COUNTRIES can only add one. Read on every access, so a test can turn
 * Mexico off and on again; with `mexicoOff()` false, the table is the agent's own. For a test file's vi.mock:
 *
 *   const offered = vi.hoisted(() => ({ mexicoOff: false }));
 *   vi.mock("@tesoreria/agent", async (importOriginal) =>
 *     (await import("./support/offered")).withMexicoSwitch(await importOriginal(), () => offered.mexicoOff));
 */
export function withMexicoSwitch(agent: typeof Agent, mexicoOff: () => boolean): typeof Agent {
  return {
    ...agent,
    CURRENCIES: agent.CURRENCIES.map((currency) =>
      currency.symbol === "wMXN"
        ? Object.defineProperty({ ...currency }, "offered", { get: () => !mexicoOff() && currency.offered, enumerable: true })
        : currency,
    ),
  };
}
