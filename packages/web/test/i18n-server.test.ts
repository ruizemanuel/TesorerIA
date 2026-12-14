import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  acceptLanguage: null as string | null,
  /** The page's other headers, as mockHeaders sets them. */
  headers: {} as Record<string, string>,
  /** The server's variables beyond the ones every run has, as mockEnv sets them. */
  env: {} as Record<string, string>,
  /** Mexico turned off in the agent's table, for a country with a table that isn't offered. */
  mexicoOff: false,
  /** Colombia turned off in the agent's table, the same way. */
  colombiaOff: false,
}));
vi.mock("@tesoreria/agent", async (importOriginal) =>
  (await import("./support/offered")).withOfferedSwitch(await importOriginal(), () => ({
    ...(request.mexicoOff ? { wMXN: false } : {}),
    ...(request.colombiaOff ? { wCOP: false } : {}),
  })),
);
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "lang" && request.cookie !== undefined ? { name, value: request.cookie } : undefined) }),
  headers: async () => new Headers({ ...(request.acceptLanguage === null ? {} : { "accept-language": request.acceptLanguage }), ...request.headers }),
}));
// The server's settings as it reads them from its variables: EXTRA_COUNTRIES goes through the real parser.
vi.mock("../src/lib/env", async (importOriginal) => {
  const { parseEnv } = await importOriginal<typeof import("../src/lib/env")>();
  const base = { CHAIN_MODE: "fork", RP_ID: "localhost", ORIGIN: "http://localhost:3000", SESSION_SECRET: "s".repeat(32) };
  return { parseEnv, env: () => parseEnv({ ...base, ...request.env }) };
});

const { getLocale, getMessages, getPageCountry } = await import("../src/lib/i18n/server");
const { messagesOf, requestCountryOf } = await import("../src/lib/i18n/request");
const { messagesFor } = await import("../src/lib/i18n/messages");
const { en } = await import("../src/lib/i18n/en");
const { COUNTRIES } = await import("../src/lib/countries");

const mockHeaders = (headers: Record<string, string>) => {
  request.headers = headers;
};
const mockEnv = (env: Record<string, string>) => {
  request.env = env;
};
const apiRequest = (headers: Record<string, string>) => new Request("http://localhost:3000/api/x", { method: "POST", headers });

beforeEach(() => {
  request.cookie = undefined;
  request.acceptLanguage = null;
  mockHeaders({});
  mockEnv({});
  request.mexicoOff = false;
  request.colombiaOff = false;
});

describe("getLocale", () => {
  it("reads the page's language from its cookie, then from the browser", async () => {
    request.cookie = "en";
    expect(await getLocale("AR")).toBe("en");
    request.cookie = undefined;
    request.acceptLanguage = "en-US,en;q=0.9";
    expect(await getLocale("AR")).toBe("en");
    request.acceptLanguage = null;
    expect(await getLocale("AR")).toBe("es");
  });

  it("picks the page's language for the country it's asked for", async () => {
    request.cookie = "pt";
    request.acceptLanguage = "es-AR";
    expect(await getLocale("AR")).toBe("es");
    expect(await getLocale("MX")).toBe("es");
    request.cookie = undefined;
    request.acceptLanguage = null;
    expect(await getLocale("AR")).toBe("es");
  });

  it("gives a page of Brazil Portuguese or English, and English, the one that says reais, to a browser and a cookie in Spanish", async () => {
    // A Brazilian draft's invitation reads these (invitacion/[code]/page.tsx: getMessages(countryCodeOf(draft.currency))).
    request.cookie = "es";
    request.acceptLanguage = "es-AR";
    expect(await getLocale("BR")).toBe("en");
    const spanishBrowser = await getMessages("BR");
    expect(spanishBrowser).toBe(messagesFor("en", "BR"));
    expect(spanishBrowser.fund.cashOut).toBe("Cash out to reais");
    expect(spanishBrowser.country).toBe(COUNTRIES.BR);
    // Its own language is Portuguese: the browser's, or none at all.
    request.cookie = undefined;
    request.acceptLanguage = "pt-BR,pt;q=0.9,en;q=0.8";
    expect(await getMessages("BR")).toBe(messagesFor("pt", "BR"));
    request.acceptLanguage = null;
    expect(await getLocale("BR")).toBe("pt");
    request.cookie = "en";
    expect(await getMessages("BR")).toBe(messagesFor("en", "BR"));
    // And the same browser in Spanish is Spanish for Argentina and Mexico, whose own language it is.
    request.cookie = undefined;
    request.acceptLanguage = "es-AR";
    expect(await getLocale("AR")).toBe("es");
    expect(await getLocale("MX")).toBe("es");
  });

  it("hands over that language's dictionary, for Argentina when the page names no country", async () => {
    request.cookie = "en";
    expect(await getMessages()).toEqual({ ...en, country: COUNTRIES.AR });
    expect((await getMessages("MX")).country).toBe(COUNTRIES.MX);
  });
});

describe("the country of a page outside any fund (spec, 6)", () => {
  it("takes the IP's country only when it's offered", async () => {
    mockHeaders({ "x-vercel-ip-country": "MX" });
    expect(await getPageCountry()).toBe("MX");
    request.mexicoOff = true;
    expect(await getPageCountry()).toBe("AR");
    // A local run can add it back.
    mockEnv({ EXTRA_COUNTRIES: "MX" });
    expect(await getPageCountry()).toBe("MX");
    mockHeaders({});
    expect(await getPageCountry()).toBe("AR");
  });

  it("takes a Colombian IP's country only while Colombia is offered, and gives Argentina once it's turned off", async () => {
    mockHeaders({ "x-vercel-ip-country": "CO" });
    expect(await getPageCountry()).toBe("CO");
    expect(await getMessages()).toBe(messagesFor("es", "CO"));
    request.colombiaOff = true;
    expect(await getPageCountry()).toBe("AR");
    expect(await getMessages()).toBe(messagesFor("es", "AR"));
  });

  it("speaks the IP's country when the page names none, and the one it names when it does", async () => {
    mockHeaders({ "x-vercel-ip-country": "MX" });
    expect(await getMessages()).toBe(messagesFor("es", "MX"));
    expect(await getMessages("AR")).toBe(messagesFor("es", "AR"));
    request.cookie = "en";
    expect(await getMessages()).toBe(messagesFor("en", "MX"));
  });

  it("gives Argentina to a country without a table", async () => {
    for (const ip of ["PE", "US", "", "XX"]) {
      mockHeaders({ "x-vercel-ip-country": ip });
      expect(await getPageCountry(), ip).toBe("AR");
    }
  });
});

describe("the country of an API request (spec, 6)", () => {
  it("takes the IP's country only when it's offered", () => {
    expect(requestCountryOf(apiRequest({ "x-vercel-ip-country": "MX" }))).toBe("MX");
    expect(requestCountryOf(apiRequest({}))).toBe("AR");
    expect(requestCountryOf(apiRequest({ "x-vercel-ip-country": "BR" }))).toBe("BR");
    request.mexicoOff = true;
    expect(requestCountryOf(apiRequest({ "x-vercel-ip-country": "MX" }))).toBe("AR");
  });

  it("takes a Colombian IP's country only while Colombia is offered, but a Colombian page's even once it's turned off", () => {
    expect(requestCountryOf(apiRequest({ "x-vercel-ip-country": "CO" }))).toBe("CO");
    request.colombiaOff = true;
    expect(requestCountryOf(apiRequest({ "x-vercel-ip-country": "CO" }))).toBe("AR");
    // A Colombian fund's pages say Colombia, offered or not: the fund keeps its country.
    expect(requestCountryOf(apiRequest({ "x-page-country": "CO", "x-vercel-ip-country": "AR" }))).toBe("CO");
    expect(messagesOf(apiRequest({ "x-page-country": "CO" }))).toBe(messagesFor("es", "CO"));
  });

  it("takes the country of the page that asked before the IP's, even one no longer offered", () => {
    // A member of a Mexican fund, from Argentina: the fund's pages say which country they are.
    expect(requestCountryOf(apiRequest({ "x-vercel-ip-country": "AR", "x-page-country": "MX" }))).toBe("MX");
    expect(requestCountryOf(apiRequest({ "x-page-country": "AR", "x-vercel-ip-country": "MX" }))).toBe("AR");
    expect(messagesOf(apiRequest({ "x-page-country": "MX" }))).toBe(messagesFor("es", "MX"));
    // A fund's country is still its own after the country is turned off (spec of Mexico, 13).
    request.mexicoOff = true;
    expect(requestCountryOf(apiRequest({ "x-page-country": "MX" }))).toBe("MX");
    // A Brazilian fund's pages say Brazil, whatever the IP's.
    expect(requestCountryOf(apiRequest({ "x-page-country": "BR", "x-vercel-ip-country": "AR" }))).toBe("BR");
    // Anything but a country with a table is no hint at all.
    for (const hint of ["PE", "mx", "", "XX"]) expect(requestCountryOf(apiRequest({ "x-page-country": hint })), hint).toBe("AR");
  });

  it("answers in the request's language, for the country it's given or else the IP's", () => {
    const mexican = apiRequest({ "x-vercel-ip-country": "MX" });
    expect(messagesOf(mexican)).toBe(messagesFor("es", "MX"));
    expect(messagesOf(mexican, "AR")).toBe(messagesFor("es", "AR"));
    expect(messagesOf(apiRequest({ "x-vercel-ip-country": "MX", cookie: "lang=en" }))).toBe(messagesFor("en", "MX"));
    expect(messagesOf(apiRequest({}), "MX")).toBe(messagesFor("es", "MX"));
    expect(messagesOf(apiRequest({ "accept-language": "en-US" }))).toBe(messagesFor("en", "AR"));
  });
});
