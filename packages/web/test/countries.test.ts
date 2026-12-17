import { WARS } from "@tesoreria/agent";
import { getAddress } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNTRIES, countryOfCurrency, languagesOf, offeredCountries, requestCountry, speaks, wordsOf } from "../src/lib/countries";

const offered = vi.hoisted(() => ({ mexicoOff: false, brazilOff: false, colombiaOff: false }));
vi.mock("@tesoreria/agent", async (importOriginal) =>
  (await import("./support/offered")).withOfferedSwitch(await importOriginal(), () => ({
    ...(offered.mexicoOff ? { wMXN: false } : {}),
    ...(offered.brazilOff ? { wBRL: false } : {}),
    ...(offered.colombiaOff ? { wCOP: false } : {}),
  })),
);
beforeEach(() => {
  offered.mexicoOff = false;
  offered.brazilOff = false;
  offered.colombiaOff = false;
});

describe("countries", () => {
  it("finds each country by its currency, and nothing for wPEN or an unknown token", () => {
    expect(countryOfCurrency(WARS)?.code).toBe("AR");
    expect(countryOfCurrency(getAddress("0x337E7456B420bD3481e7FA61fA9850343d610d34"))?.code).toBe("MX");
    expect(countryOfCurrency("0x4F34c8b3b5FB6D98Da888F0feA543d4d9C9F2eBE")).toBeUndefined();
  });

  it("finds Brazil by wBRL, offers it, and keeps its defaults under wBRL's caps", () => {
    expect(countryOfCurrency(getAddress("0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0"))?.code).toBe("BR");
    expect(offeredCountries([])).toEqual(["AR", "MX", "BR", "CO"]);
    expect(COUNTRIES.BR.defaults.weeklyCap <= COUNTRIES.BR.currency.limits.reimbursement).toBe(true);
    expect(languagesOf(COUNTRIES.BR)).toEqual(["pt", "en"]);
    expect(COUNTRIES.BR.dictionary).toBe("portuguese");
    expect(wordsOf({ locale: "pt", country: COUNTRIES.BR }).bankAccount).toBe("chave Pix");
    expect(wordsOf({ locale: "en", country: COUNTRIES.BR }).timeName).toBe("Brasília time");
    // Brasília and Buenos Aires are both UTC-3 today, so no clock tells them apart: the zone is pinned by its name.
    expect(COUNTRIES.BR.timeZone).toBe("America/Sao_Paulo");
  });

  it("finds Colombia by wCOP, offers it, and keeps its defaults under wCOP's caps", () => {
    expect(countryOfCurrency(getAddress("0x8a1D45e102e886510e891d2Ec656a708991e2D76"))?.code).toBe("CO");
    expect(offeredCountries([])).toEqual(["AR", "MX", "BR", "CO"]);
    expect(COUNTRIES.CO.defaults.weeklyCap <= COUNTRIES.CO.currency.limits.reimbursement).toBe(true);
    expect(languagesOf(COUNTRIES.CO)).toEqual(["es", "en"]);
    expect(requestCountry("CO", offeredCountries([]))).toBe("CO"); // A visitor from Colombia sees Colombia's page.
    expect(requestCountry("co", offeredCountries([]))).toBe("CO");
    offered.colombiaOff = true;
    expect(offeredCountries([])).toEqual(["AR", "MX", "BR"]);
    expect(requestCountry("CO", offeredCountries([]))).toBe("AR"); // And Argentina's once it's turned off.
  });

  it("offers Argentina, Mexico, Brazil and Colombia, whose currencies the agent's table offers", () => {
    expect(offeredCountries([])).toEqual(["AR", "MX", "BR", "CO"]);
    // An extra country the table already offers is still offered once.
    expect(offeredCountries(["MX", "BR", "CO"])).toEqual(["AR", "MX", "BR", "CO"]);
  });

  it("adds the extra ones to the countries whose currency is offered", () => {
    offered.mexicoOff = true;
    offered.brazilOff = true;
    offered.colombiaOff = true;
    expect(offeredCountries([])).toEqual(["AR"]);
    expect(offeredCountries(["MX"])).toEqual(["AR", "MX"]);
    expect(offeredCountries(["BR"])).toEqual(["AR", "BR"]);
    expect(offeredCountries(["CO"])).toEqual(["AR", "CO"]);
  });

  it("takes the IP's country only when it's offered", () => {
    expect(requestCountry("MX", ["AR"])).toBe("AR");
    expect(requestCountry("mx", ["AR", "MX"])).toBe("MX");
    expect(requestCountry(null, ["AR", "MX"])).toBe("AR");
    expect(requestCountry("BR", ["AR", "MX"])).toBe("AR");
  });

  it("keeps each country's defaults under its currency's balance cap", () => {
    for (const c of Object.values(COUNTRIES)) expect(c.defaults.weeklyCap <= c.currency.limits.balanceCap).toBe(true);
  });

  it("gives each country an example expense at its own scale, within its default weekly cap", () => {
    expect(COUNTRIES.AR.examples.expense).toBe(45_000n * 10n ** 18n);
    expect(COUNTRIES.MX.examples.expense).toBe(450n * 10n ** 18n);
    expect(COUNTRIES.BR.examples.expense).toBe(135n * 10n ** 18n);
    expect(COUNTRIES.CO.examples.expense).toBe(90_000n * 10n ** 18n);
    for (const c of Object.values(COUNTRIES)) expect(c.examples.expense <= c.defaults.weeklyCap).toBe(true);
  });

  it("says each country's own language and the dictionary that speaks it", () => {
    expect(languagesOf(COUNTRIES.AR)).toEqual(["es", "en"]);
    expect([COUNTRIES.AR.dictionary, COUNTRIES.MX.dictionary, COUNTRIES.CO.dictionary]).toEqual(["rioplatense", "neutral", "neutral"]);
    expect(speaks(COUNTRIES.MX, "pt")).toBe(false);
    expect(speaks(COUNTRIES.CO, "pt")).toBe(false);
    expect(wordsOf({ locale: "es", country: COUNTRIES.AR }).bankAccount).toBe("CBU, CVU o alias");
  });
});
