import { describe, expect, it } from "vitest";
import { LOCALE_COOKIE, type Locale, isLocale, pickLocale, sideOf } from "../src/lib/i18n/locales";
import { localeOf } from "../src/lib/i18n/request";

describe("pickLocale, on a page whose own language is Spanish (Argentina and Mexico)", () => {
  it("takes the cookie first, when it names a language the page speaks", () => {
    expect(pickLocale({ cookie: "en", acceptLanguage: "es-AR,es;q=0.9" }, "es")).toBe("en");
    expect(pickLocale({ cookie: "es", acceptLanguage: "en-US,en;q=0.9" }, "es")).toBe("es");
  });

  it("ignores a cookie that names no language the page speaks", () => {
    expect(pickLocale({ cookie: "pt", acceptLanguage: "en-US" }, "es")).toBe("en");
    expect(pickLocale({ cookie: "", acceptLanguage: "es-AR" }, "es")).toBe("es");
    expect(pickLocale({ cookie: "EN", acceptLanguage: "es-AR" }, "es")).toBe("es");
  });

  it("otherwise takes the browser's first language that the page speaks, by its quality", () => {
    expect(pickLocale({ acceptLanguage: "es-AR,es;q=0.9,en;q=0.8" }, "es")).toBe("es");
    expect(pickLocale({ acceptLanguage: "es-419" }, "es")).toBe("es");
    expect(pickLocale({ acceptLanguage: "en-US,en;q=0.9" }, "es")).toBe("en");
    expect(pickLocale({ acceptLanguage: "en-GB" }, "es")).toBe("en");
    expect(pickLocale({ acceptLanguage: "es;q=0.5, en;q=0.8" }, "es")).toBe("en");
    // Portuguese first, then Spanish: the first one the page speaks wins.
    expect(pickLocale({ acceptLanguage: "pt-BR,pt;q=0.9,es;q=0.8" }, "es")).toBe("es");
  });

  it("goes in English for a browser that asks only for languages the page doesn't speak", () => {
    expect(pickLocale({ acceptLanguage: "pt-BR,pt;q=0.9" }, "es")).toBe("en");
    expect(pickLocale({ acceptLanguage: "fr-FR" }, "es")).toBe("en");
  });

  it("goes in Spanish with no header, an empty one, a wildcard, or nothing it can read", () => {
    expect(pickLocale({}, "es")).toBe("es");
    expect(pickLocale({ acceptLanguage: null }, "es")).toBe("es");
    expect(pickLocale({ acceptLanguage: "" }, "es")).toBe("es");
    expect(pickLocale({ acceptLanguage: "*" }, "es")).toBe("es");
    expect(pickLocale({ acceptLanguage: "en;q=0" }, "es")).toBe("es");
    expect(pickLocale({ acceptLanguage: ";;,," }, "es")).toBe("es");
  });
});

describe("pickLocale, by the page's own language (spec, 6)", () => {
  const BROWSERS = { spanish: "es-AR,es;q=0.9", portuguese: "pt-BR,pt;q=0.9", english: "en-US,en;q=0.9", other: "fr-FR", none: null };
  const COOKIES = { es: "es", pt: "pt", en: "en", none: undefined };
  type Table = Record<keyof typeof COOKIES, Record<keyof typeof BROWSERS, Locale>>;
  const keys = <T extends object>(object: T) => Object.keys(object) as Array<keyof T>;
  // [cookie][browser] → the page's language, for a page whose own language is `es` and for one whose is `pt`
  const ON_ES: Table = {
    es: { spanish: "es", portuguese: "es", english: "es", other: "es", none: "es" },
    pt: { spanish: "es", portuguese: "en", english: "en", other: "en", none: "es" },
    en: { spanish: "en", portuguese: "en", english: "en", other: "en", none: "en" },
    none: { spanish: "es", portuguese: "en", english: "en", other: "en", none: "es" },
  };
  const ON_PT: Table = {
    es: { spanish: "en", portuguese: "pt", english: "en", other: "en", none: "pt" },
    pt: { spanish: "pt", portuguese: "pt", english: "pt", other: "pt", none: "pt" },
    en: { spanish: "en", portuguese: "en", english: "en", other: "en", none: "en" },
    none: { spanish: "en", portuguese: "pt", english: "en", other: "en", none: "pt" },
  };

  it.each(keys(COOKIES))("takes the cookie %s only when the page speaks it", (name) => {
    for (const browser of keys(BROWSERS)) {
      const ask = { cookie: COOKIES[name], acceptLanguage: BROWSERS[browser] };
      expect(pickLocale(ask, "es"), `a ${browser} browser`).toBe(ON_ES[name][browser]);
      expect(pickLocale(ask, "pt"), `a ${browser} browser`).toBe(ON_PT[name][browser]);
    }
  });

  it("takes the browser's first language that the page speaks", () => {
    expect(pickLocale({ acceptLanguage: "pt-BR,pt;q=0.9,es;q=0.8" }, "es")).toBe("es"); // today's value
    expect(pickLocale({ acceptLanguage: "es-AR,pt;q=0.5" }, "pt")).toBe("pt");
    expect(pickLocale({ acceptLanguage: "es-AR,en;q=0.5,pt;q=0.4" }, "pt")).toBe("en");
  });
});

describe("sideOf", () => {
  it("puts English on its side and every other language on the country's own", () => {
    expect([sideOf("es"), sideOf("pt"), sideOf("en")]).toEqual(["own", "own", "en"]);
  });
});

describe("isLocale", () => {
  it("knows only the languages we have", () => {
    expect(isLocale("es")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("pt")).toBe(true);
    expect(isLocale(undefined)).toBe(false);
  });
});

describe("localeOf", () => {
  const request = (headers: Record<string, string>) => new Request("http://localhost:3000/api/x", { headers });

  it("reads the cookie among the others, and the browser's language without it", () => {
    expect(localeOf(request({ cookie: `tesoreria=abc; ${LOCALE_COOKIE}=en; other=1`, "accept-language": "es-AR" }), "AR")).toBe("en");
    expect(localeOf(request({ cookie: "tesoreria=abc", "accept-language": "en-US" }), "AR")).toBe("en");
    expect(localeOf(request({}), "AR")).toBe("es");
  });

  it("doesn't take a cookie whose name only ends like ours", () => {
    expect(localeOf(request({ cookie: "xlang=en", "accept-language": "es-AR" }), "AR")).toBe("es");
  });
});
