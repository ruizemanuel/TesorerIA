import type * as Agent from "@tesoreria/agent";

/**
 * The agent's module as it is, except that in its `CURRENCIES` export a currency's `offered` is what `overrides()` says
 * for its symbol, if it names it (`currencyOf`, and `COUNTRIES.<code>.currency` built from it, keep the real entry: the
 * web reads `offered` only from `CURRENCIES`, in offeredCountries). For the tests of what the web does with a country it
 * has a table for but doesn't offer (spec of Mexico, 13). Brazil is now such a country: the agent's table doesn't offer
 * it, and EXTRA_COUNTRIES turns it on for a local run, so a test of it needs no switch. Mexico, which is offered since
 * 26/11/2026, is the one a test turns off, to see a country that was offered and no longer is. Read on every access, so
 * a test can turn a country off and on again; a symbol `overrides()` doesn't name keeps the agent's own `offered`, so
 * with `{}` the table is the agent's. For a test file's vi.mock:
 *
 *   const offered = vi.hoisted(() => ({ mexicoOff: false }));
 *   vi.mock("@tesoreria/agent", async (importOriginal) =>
 *     (await import("./support/offered")).withOfferedSwitch(await importOriginal(), () => (offered.mexicoOff ? { wMXN: false } : {})));
 */
export function withOfferedSwitch(agent: typeof Agent, overrides: () => Partial<Record<Agent.Currency["symbol"], boolean>>): typeof Agent {
  return {
    ...agent,
    CURRENCIES: agent.CURRENCIES.map((currency) =>
      Object.defineProperty({ ...currency }, "offered", { get: () => overrides()[currency.symbol] ?? currency.offered, enumerable: true }),
    ),
  };
}
