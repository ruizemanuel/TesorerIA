import { describe, expect, it } from "vitest";
import { en } from "../src/lib/i18n/en";
import { enReais } from "../src/lib/i18n/en-reais";
import { es } from "../src/lib/i18n/es";
import { neutral } from "../src/lib/i18n/neutral";
import { pt } from "../src/lib/i18n/pt";

const CASES = [
  [5, 8],
  [1, 8],
  [8, 8],
  [0, 8],
] as const;

describe("week.paidCount: how many paid this week's dues, in every dictionary", () => {
  it.each([
    ["es", es, ["Pagaron la cuota 5 de 8.", "Pagó la cuota 1 de 8.", "Ya pagaron todos.", "Todavía nadie pagó la cuota."]],
    ["neutral", neutral, ["Pagaron la cuota 5 de 8.", "Pagó la cuota 1 de 8.", "Ya pagaron todos.", "Todavía nadie pagó la cuota."]],
    ["en", en, ["5 of 8 have paid.", "1 of 8 has paid.", "Everyone has paid.", "Nobody has paid yet."]],
    ["en-reais", enReais, ["5 of 8 have paid.", "1 of 8 has paid.", "Everyone has paid.", "Nobody has paid yet."]],
    ["pt", pt, ["5 de 8 pagaram a cota.", "1 de 8 pagou a cota.", "Todos já pagaram.", "Ninguém pagou a cota ainda."]],
  ] as const)("says it in %s: several, one, everyone and nobody", (_, dictionary, said) => {
    expect(CASES.map(([paid, members]) => dictionary.week.paidCount(paid, members))).toEqual(said);
  });
});
