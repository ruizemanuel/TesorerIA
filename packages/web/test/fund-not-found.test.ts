import { type ReactElement, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNTRIES } from "../src/lib/countries";
import { addLiveFund, addUser, randomAccount, testDb } from "./support/db";

// A fund's 404 as the server renders it, inside the fund's layout: the visitor's country by their IP, the database, and
// Next's router (the providers and the language switch ask it for things only once something's clicked).
const state = vi.hoisted(() => ({ db: null as unknown, ip: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(state.ip === null ? {} : { "x-vercel-ip-country": state.ip }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {} }) }));
vi.mock("../src/lib/env", async (importOriginal) => {
  const { parseEnv } = await importOriginal<typeof import("../src/lib/env")>();
  const base = { CHAIN_MODE: "fork", RP_ID: "localhost", ORIGIN: "http://localhost:3000", SESSION_SECRET: "s".repeat(32) };
  return { parseEnv, env: () => parseEnv(base) };
});
vi.mock("../src/lib/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/db/client")>()),
  getDb: async () => state.db,
}));

const { default: FundLayout } = await import("../src/app/f/[address]/layout");
const { default: FundNotFound } = await import("../src/app/f/[address]/not-found");

/** What a fund's page that calls notFound() shows at `address`: the fund's 404 inside the fund's layout. */
async function notFoundAt(address: string) {
  const tree = await FundLayout({ children: createElement(FundNotFound), params: Promise.resolve({ address }) });
  const markup = renderToStaticMarkup(tree as ReactElement).replaceAll("&#x27;", "'");
  return { markup, lang: /<div lang="([^"]+)"/.exec(markup)?.[1] };
}

beforeEach(async () => {
  state.db = await testDb();
  state.ip = null;
});

describe("a fund's 404 (spec, 6)", () => {
  it("speaks Portuguese for a wBRL fund, to a visitor from Argentina", async () => {
    // Someone who isn't part of a fund of Brazil, following its link: the page speaks the fund's country, as the rest of
    // its pages do, and never says whether they're part of it.
    const db = state.db as Awaited<ReturnType<typeof testDb>>;
    const ana = await addUser(db, "Ana");
    const address = randomAccount();
    await addLiveFund(db, { creatorId: ana.id, address, members: [ana.id], version: 2, currency: COUNTRIES.BR.currency.token });
    const { markup, lang } = await notFoundAt(address);
    expect(lang).toBe("pt-BR");
    expect(markup).toContain("Não encontramos essa página");
    expect(markup).toContain("Pode ser que o link esteja errado ou que você não faça parte deste fundo.");
    expect(markup).toContain("Ir para o início");
    expect(markup).toContain('aria-label="Português" aria-pressed="true"');
    expect(markup).not.toContain("No encontramos");
  });

  it("speaks neutral Spanish for a wMXN fund, to a visitor from Argentina, as the fund's other pages do", async () => {
    const db = state.db as Awaited<ReturnType<typeof testDb>>;
    const ana = await addUser(db, "Ana");
    const address = randomAccount();
    await addLiveFund(db, { creatorId: ana.id, address, members: [ana.id], version: 2, currency: COUNTRIES.MX.currency.token });
    const { markup, lang } = await notFoundAt(address);
    expect(lang).toBe("es-MX");
    expect(markup).toContain("Puede que el enlace esté mal o que no seas parte de este fondo.");
  });

  it("speaks Rioplatense Spanish for a wARS fund, to a visitor from Mexico", async () => {
    state.ip = "MX";
    const db = state.db as Awaited<ReturnType<typeof testDb>>;
    const ana = await addUser(db, "Ana");
    const address = randomAccount();
    await addLiveFund(db, { creatorId: ana.id, address, members: [ana.id], version: 2, currency: COUNTRIES.AR.currency.token });
    const { markup, lang } = await notFoundAt(address);
    expect(lang).toBe("es-AR");
    expect(markup).toContain("Puede que el link esté mal o que no seas parte de este fondo.");
  });

  it("speaks neutral Spanish for an address no fund has, to a visitor from Mexico, as the site's 404 does", async () => {
    state.ip = "MX";
    const { markup, lang } = await notFoundAt(randomAccount());
    expect(lang).toBe("es-MX");
    expect(markup).toContain("No encontramos esa página");
    expect(markup).toContain("Puede que el enlace esté mal o que no seas parte de este fondo.");
  });

  it("speaks Rioplatense Spanish for an address no fund has, to a visitor from Argentina", async () => {
    state.ip = "AR";
    const { markup, lang } = await notFoundAt(randomAccount());
    expect(lang).toBe("es-AR");
    expect(markup).toContain("Puede que el link esté mal o que no seas parte de este fondo.");
  });

  it("speaks neutral Spanish for an address that isn't one, to a visitor from Mexico", async () => {
    state.ip = "MX";
    const { markup, lang } = await notFoundAt("not-an-address");
    expect(lang).toBe("es-MX");
    expect(markup).toContain("Puede que el enlace esté mal o que no seas parte de este fondo.");
  });
});
