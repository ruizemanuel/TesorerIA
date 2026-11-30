import type { Metadata } from "next";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COUNTRIES } from "../src/lib/countries";
import type { Db } from "../src/lib/db/client";
import { createDraft } from "../src/lib/funds";
import { messagesFor } from "../src/lib/i18n/messages";
import { WARS, addLiveFund, addUser, randomAccount, testDb } from "./support/db";

// Entrar as the server renders it for someone without a session: the request's headers, the database, and Next's
// router (the language switch and the button ask it for things only once they're clicked).
const state = vi.hoisted(() => ({
  db: null as unknown,
  dbError: null as Error | null,
  acceptLanguage: null as string | null,
  cookie: undefined as string | undefined,
  ip: null as string | null,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "lang" && state.cookie !== undefined ? { name, value: state.cookie } : undefined) }),
  headers: async () =>
    new Headers({
      ...(state.acceptLanguage === null ? {} : { "accept-language": state.acceptLanguage }),
      ...(state.ip === null ? {} : { "x-vercel-ip-country": state.ip }),
    }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  redirect: (to: string) => {
    throw new Error(`redirected to ${to}`);
  },
}));
vi.mock("../src/lib/env", async (importOriginal) => {
  const { parseEnv } = await importOriginal<typeof import("../src/lib/env")>();
  const base = { CHAIN_MODE: "fork", RP_ID: "localhost", ORIGIN: "http://localhost:3000", SESSION_SECRET: "s".repeat(32) };
  return { parseEnv, env: () => parseEnv(base) };
});
vi.mock("../src/lib/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/db/client")>()),
  getDb: async () => {
    if (state.dbError !== null) throw state.dbError;
    return state.db;
  },
}));
vi.mock("../src/lib/current-user", () => ({ currentUser: async () => null }));

const { default: EnterPage, generateMetadata } = await import("../src/app/entrar/page");

const search = (next?: string) => ({ searchParams: Promise.resolve(next === undefined ? {} : { next }) });
/** The page's markup, with the apostrophes React escapes as the page shows them. */
const page = async (next?: string) => renderToStaticMarkup((await EnterPage(search(next))) as ReactElement).replaceAll("&#x27;", "'");
const metadata = (next?: string) => generateMetadata(search(next));
/** The `lang` of the page's main, and the languages its switch offers, with a star on the one it's in. */
const langOf = (markup: string) => /<main lang="([^"]+)"/.exec(markup)?.[1];
const switchOf = (markup: string) =>
  [...markup.matchAll(/aria-label="([^"]+)" aria-pressed="(true|false)"/g)].map(([, name, on]) => `${name}${on === "true" ? "*" : ""}`);

const PORTUGUESE_PREVIEW = {
  type: "website",
  siteName: "TesorerIA",
  locale: "pt_BR",
  images: [{ url: "/og/portuguese.png", width: 1200, height: 630, alt: "TesorerIA: o dinheiro do grupo, sem tesoureiro." }],
};

let db: Db;
let errors: MockInstance<typeof console.error>;
let brazilianFund: `0x${string}`;
let argentineFund: `0x${string}`;
let brazilianDraft: string;

beforeEach(async () => {
  db = await testDb();
  state.db = db;
  state.dbError = null;
  state.acceptLanguage = null;
  state.cookie = undefined;
  state.ip = null;
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const ana = await addUser(db, "Ana");
  [brazilianFund, argentineFund] = [randomAccount(), randomAccount()];
  await addLiveFund(db, { creatorId: ana.id, address: brazilianFund, members: [ana.id], version: 2, currency: COUNTRIES.BR.currency.token });
  await addLiveFund(db, { creatorId: ana.id, address: argentineFund, members: [ana.id] });
  const draft = await createDraft(
    db,
    ana.id,
    { name: "Futebol de quinta", agreedExpense: "a quadra", weeklyFee: 30n * WARS, weeklyCap: 180n * WARS },
    messagesFor("pt", "BR"),
  );
  if (!draft.ok) throw new Error(draft.error);
  brazilianDraft = draft.id;
});
afterEach(() => {
  errors.mockRestore();
});

describe("Entrar, on the way to a fund (spec, 6)", () => {
  it("speaks a Brazilian fund's Portuguese to a browser that names no language, as the fund's pages will", async () => {
    const markup = await page(`/f/${brazilianFund}`);
    expect(langOf(markup)).toBe("pt-BR");
    expect(markup).toContain("Entre no seu fundo");
    expect(switchOf(markup)).toEqual(["Português*", "English"]);
    expect(await metadata(`/f/${brazilianFund}`)).toEqual({
      title: "Entre no seu fundo",
      description: "O dinheiro do grupo, sem tesoureiro.",
      openGraph: PORTUGUESE_PREVIEW,
    });
  });

  it("speaks Brazil's English to a browser in Spanish, and so does its preview, with an Open Graph of its own", async () => {
    state.acceptLanguage = "es-AR";
    const markup = await page(`/f/${brazilianFund.toLowerCase()}/movimientos`);
    expect(langOf(markup)).toBe("en");
    expect(markup).toContain("Log in to your fund");
    expect(switchOf(markup)).toEqual(["Português", "English*"]);
    expect(await metadata(`/f/${brazilianFund.toLowerCase()}/movimientos`)).toEqual({
      title: "Log in to your fund",
      description: "The group's treasury, without a treasurer.",
      openGraph: {
        type: "website",
        siteName: "TesorerIA",
        locale: "en_US",
        images: [{ url: "/og/rioplatense.png", width: 1200, height: 630, alt: "TesorerIA: the group's treasury, without a treasurer." }],
      },
    });
  });

  it("speaks a Brazilian draft's Portuguese", async () => {
    const markup = await page(`/f/borrador/${brazilianDraft}`);
    expect(langOf(markup)).toBe("pt-BR");
    expect(markup).toContain("Entre no seu fundo");
    expect(await metadata(`/f/borrador/${brazilianDraft}`)).toMatchObject({ title: "Entre no seu fundo", openGraph: PORTUGUESE_PREVIEW });
  });

  it("speaks an Argentine fund's Rioplatense to a visitor from Mexico, as the fund's pages do", async () => {
    state.ip = "MX";
    state.acceptLanguage = "es-MX";
    const markup = await page(`/f/${argentineFund}`);
    expect(langOf(markup)).toBe("es-AR");
    expect(markup).toContain("Entrá a tu fondo");
    expect(await metadata(`/f/${argentineFund}`)).toMatchObject({ title: "Entrá a tu fondo", openGraph: { locale: "es_AR" } });
  });
});

/**
 * Anywhere else Entrar is the page it was: the visitor's country, which the root layout already speaks (its provider and
 * <html lang>), so its main says no language of its own, and its title is the only metadata it sets.
 */
describe("Entrar, anywhere else: the visitor's country, as before", () => {
  /** A page that leads to no fund, to a fund no one has, to something that isn't one, or to a draft that doesn't exist. */
  const elsewhere = [undefined, "/", "/crear", `/f/${randomAccount()}`, "/f/nope", `/f/borrador/${crypto.randomUUID()}`, "/f/borrador/nope"];
  /** The title and nothing else: the site's own description and preview stay, the visitor's. */
  const titleOnly = (metadata: Metadata) => {
    expect(Object.keys(metadata)).toEqual(["title"]);
    return metadata.title;
  };

  it("speaks Rioplatense to a visitor from Argentina", async () => {
    state.acceptLanguage = "es-AR";
    for (const next of elsewhere) {
      const markup = await page(next);
      expect(markup, next).toContain('<main class="');
      expect(markup, next).toContain("Entrá a tu fondo");
      expect(titleOnly(await metadata(next)), next).toBe("Entrá a tu fondo");
    }
  });

  it("speaks neutral Spanish to a visitor from Mexico", async () => {
    state.ip = "MX";
    state.acceptLanguage = "es-MX";
    for (const next of elsewhere) {
      const markup = await page(next);
      expect(markup, next).toContain('<main class="');
      expect(markup, next).toContain("Entra a tu fondo");
      expect(titleOnly(await metadata(next)), next).toBe("Entra a tu fondo");
    }
  });

  it("speaks the visitor's when the database can't say whose the fund is, and logs it", async () => {
    state.dbError = new Error("the database took too long");
    const markup = await page(`/f/${brazilianFund}`);
    expect(markup).toContain('<main class="');
    expect(markup).toContain("Entrá a tu fondo");
    expect(titleOnly(await metadata(`/f/${brazilianFund}`))).toBe("Entrá a tu fondo");
    expect(errors).toHaveBeenCalled();
  });
});
