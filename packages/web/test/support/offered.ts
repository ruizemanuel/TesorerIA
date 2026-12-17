import type * as Agent from "@tesoreria/agent";

/**
 * The agent's module, except that a currency's `offered` in `CURRENCIES` is what `overrides()` says for its symbol.
 * `currencyOf` and `COUNTRIES.<code>.currency`, built from it, keep the real entry: the web reads `offered` only from `CURRENCIES`.
 */
export function withOfferedSwitch(agent: typeof Agent, overrides: () => Partial<Record<Agent.Currency["symbol"], boolean>>): typeof Agent {
  return {
    ...agent,
    CURRENCIES: agent.CURRENCIES.map((currency) =>
      Object.defineProperty({ ...currency }, "offered", { get: () => overrides()[currency.symbol] ?? currency.offered, enumerable: true }),
    ),
  };
}
