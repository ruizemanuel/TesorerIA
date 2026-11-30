import { USDT, WARS as WARS_TOKEN } from "@tesoreria/agent";
import type { Metadata } from "next";
import { getAddress } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNTRIES, type CountryCode } from "../src/lib/countries";
import type { Db } from "../src/lib/db/client";
import type { FundView } from "../src/lib/fund-view";
import type { Locale } from "../src/lib/i18n/locales";
import type { FundScreen } from "../src/lib/read-fund";
import { WARS, addLiveFund, addUser, testDb } from "./support/db";

const FUND = getAddress("0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD");

const state: {
  db: Db | null;
  acceptLanguage: string;
  cookie: string | undefined;
  reads: string[];
  country: CountryCode;
  ip: string | null;
  mexicoOff: boolean;
  extraCountries: string;
} = {
  db: null,
  acceptLanguage: "es-AR",
  cookie: undefined,
  reads: [],
  country: "AR",
  ip: null,
  mexicoOff: false,
  extraCountries: "",
};

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "lang" && state.cookie !== undefined ? { name, value: state.cookie } : undefined) }),
  headers: async () => new Headers({ "accept-language": state.acceptLanguage, ...(state.ip === null ? {} : { "x-vercel-ip-country": state.ip }) }),
}));
// The server's settings as it reads them from its variables, with the countries a local run adds (EXTRA_COUNTRIES) while
// state.extraCountries names them: Brazil isn't offered otherwise.
vi.mock("../src/lib/env", async (importOriginal) => {
  const { parseEnv } = await importOriginal<typeof import("../src/lib/env")>();
  const base = { CHAIN_MODE: "fork", RP_ID: "localhost", ORIGIN: "http://localhost:3000", SESSION_SECRET: "s".repeat(32) };
  return { parseEnv, env: () => parseEnv({ ...base, EXTRA_COUNTRIES: state.extraCountries }) };
});
// The agent's table, with Mexico turned off while state.mexicoOff says so.
vi.mock("@tesoreria/agent", async (importOriginal) =>
  (await import("./support/offered")).withOfferedSwitch(await importOriginal(), () => (state.mexicoOff ? { wMXN: false } : {})),
);
vi.mock("../src/lib/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/db/client")>()),
  getDb: async () => state.db,
}));
// The public screen reads the chain: here it's the real group's fund, public, and no other.
vi.mock("../src/lib/read-fund", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/read-fund")>()),
  loadPublicFundScreen: async (address: string, locale: Locale) => {
    state.reads.push(`${locale}:${address}`);
    return getAddress(address) === FUND ? screen() : null;
  },
}));

const invitation = await import("../src/app/invitacion/[code]/page");
const publicView = await import("../src/app/f/[address]/publico/page");
const publicMovements = await import("../src/app/f/[address]/publico/movimientos/page");
const create = await import("../src/app/crear/page");
const enter = await import("../src/app/entrar/page");

function screen(): FundScreen {
  const view: FundView = {
    address: FUND,
    name: "Fútbol de los jueves",
    agreedExpense: "la cancha",
    closed: false,
    balance: 80_000n * WARS,
    version: 1,
    currency: WARS_TOKEN,
    dollar: USDT,
    feeBps: 0,
    balanceCap: 450_000n * WARS,
    counted: 80_000n * WARS,
    weeklyFee: 10_000n * WARS,
    weeklyCap: 60_000n * WARS,
    spentThisWeek: 0n,
    leftThisWeek: 60_000n * WARS,
    votesRequired: 5,
    week: 2n,
    rows: [],
    me: null,
  };
  return {
    fundId: "fund-1",
    block: 81_300_000n,
    country: state.country,
    view,
    timeline: [],
    weekSummaries: [],
    invite: null,
    viewerIsMember: false,
    publicView: true,
    contributionOnItsWay: false,
    cashOutOnItsWay: false,
    proposalsLeft: null,
    giveBackMax: null,
  };
}

const params = <T>(value: T) => ({ params: Promise.resolve(value) });
/**
 * A page's own title and description, and nothing of Open Graph or X: Next copies those two into them, with the name,
 * only while the page leaves them alone. A page's openGraph would replace the site's whole, and its image with it.
 */
const ownOnly = (metadata: Metadata) => {
  expect(metadata).not.toHaveProperty("openGraph");
  expect(metadata).not.toHaveProperty("twitter");
  return metadata;
};

beforeEach(async () => {
  state.db = await testDb();
  state.acceptLanguage = "es-AR";
  state.cookie = undefined;
  state.reads = [];
  state.country = "AR";
  state.ip = null;
  state.mexicoOff = false;
  state.extraCountries = "";
});

describe("each page's title in the link preview", () => {
  it("names the fund an invitation is to, in the reader's language", async () => {
    const ana = await addUser(state.db!, "Ana");
    const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id] });
    expect(ownOnly(await invitation.generateMetadata(params({ code: fund.inviteCode })))).toEqual({
      title: "Te invitaron a Fútbol de los jueves",
      description: "Sumate al fondo del grupo en TesorerIA.",
    });
    state.acceptLanguage = "en-US,en;q=0.9";
    expect(ownOnly(await invitation.generateMetadata(params({ code: fund.inviteCode })))).toEqual({
      title: "You're invited to Fútbol de los jueves",
      description: "Join the group's fund on TesorerIA.",
    });
  });

  it("gives the invitation to a fund of Mexico the neutral Spanish, Mexico's locale and the neutral image, which a page's own Open Graph has to carry whole", async () => {
    const ana = await addUser(state.db!, "Ana");
    const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id], currency: COUNTRIES.MX.currency.token });
    expect(await invitation.generateMetadata(params({ code: fund.inviteCode }))).toEqual({
      title: "Te invitaron a Fútbol de los jueves",
      description: "Únete al fondo del grupo en TesorerIA.",
      openGraph: {
        type: "website",
        siteName: "TesorerIA",
        locale: "es_MX",
        images: [{ url: "/og/neutral.png", width: 1200, height: 630, alt: "TesorerIA: el dinero del grupo, sin tesorero." }],
      },
    });
    // In English it is the image of today, so the site's Open Graph stays.
    state.acceptLanguage = "en-US,en;q=0.9";
    expect(ownOnly(await invitation.generateMetadata(params({ code: fund.inviteCode })))).toEqual({
      title: "You're invited to Fútbol de los jueves",
      description: "Join the group's fund on TesorerIA.",
    });
  });

  it("names the invitation to a fund of Brazil in Portuguese, or in English to a browser and a cookie in Spanish (spec of Brazil, Review Focus 1)", async () => {
    const ana = await addUser(state.db!, "Ana");
    const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id], currency: COUNTRIES.BR.currency.token });
    const title = async () => {
      const { title, description } = await invitation.generateMetadata(params({ code: fund.inviteCode }));
      return { title, description };
    };
    // The browser says Spanish, and so does its cookie: neither is a language of Brazil's pages, so it's English.
    state.cookie = "es";
    expect(await title()).toEqual({ title: "You're invited to Fútbol de los jueves", description: "Join the group's fund on TesorerIA." });
    state.cookie = undefined;
    state.acceptLanguage = "pt-BR,pt;q=0.9";
    expect(await title()).toEqual({ title: "Convite para Fútbol de los jueves", description: "Participe do fundo do grupo na TesorerIA." });
  });

  describe("a fund of Brazil, and a Portuguese page of the site (Brazil's)", () => {
    const portuguese = {
      type: "website",
      siteName: "TesorerIA",
      locale: "pt_BR",
      images: [{ url: "/og/portuguese.png", width: 1200, height: 630, alt: "TesorerIA: o dinheiro do grupo, sem tesoureiro." }],
    };
    const todaysInEnglish = {
      type: "website",
      siteName: "TesorerIA",
      locale: "en_US",
      images: [{ url: "/og/rioplatense.png", width: 1200, height: 630, alt: "TesorerIA: the group's treasury, without a treasurer." }],
    };

    it("gives its invitation in Portuguese Brazil's locale and the Portuguese image, which a page's own Open Graph has to carry whole", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id], currency: COUNTRIES.BR.currency.token });
      state.acceptLanguage = "pt-BR,pt;q=0.9";
      expect(await invitation.generateMetadata(params({ code: fund.inviteCode }))).toEqual({
        title: "Convite para Fútbol de los jueves",
        description: "Participe do fundo do grupo na TesorerIA.",
        openGraph: portuguese,
      });
    });

    it("gives its public view and movements in Portuguese the same", async () => {
      state.country = "BR";
      state.acceptLanguage = "pt-BR,pt;q=0.9";
      for (const page of [publicView, publicMovements]) {
        expect(await page.generateMetadata(params({ address: FUND.toLowerCase() }))).toEqual({
          title: "Fútbol de los jueves",
          description: "Fútbol de los jueves, ao vivo: quanto tem no fundo, quem pagou a cota e o que o agente fez.",
          openGraph: portuguese,
        });
      }
    });

    it("leaves its invitation in English to the site's, as every English page says it, when the site is in English too", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id], currency: COUNTRIES.BR.currency.token });
      state.acceptLanguage = "en-US,en;q=0.9";
      expect(ownOnly(await invitation.generateMetadata(params({ code: fund.inviteCode })))).toEqual({
        title: "You're invited to Fútbol de los jueves",
        description: "Join the group's fund on TesorerIA.",
      });
    });

    it("gives its invitation in English, to a visitor whose cookie says Spanish, an Open Graph of its own: the site's would say Argentina's", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id], currency: COUNTRIES.BR.currency.token });
      state.cookie = "es";
      expect(await invitation.generateMetadata(params({ code: fund.inviteCode }))).toEqual({
        title: "You're invited to Fútbol de los jueves",
        description: "Join the group's fund on TesorerIA.",
        openGraph: todaysInEnglish,
      });
    });

    it("gives an Argentine fund's invitation, on a Portuguese page of the site, its own Open Graph with the copy of today's image", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id] });
      // A visitor from Brazil (a local run offers it) whose browser prefers Spanish and then Portuguese: the site's page is
      // Portuguese, and the fund's, which doesn't speak Portuguese, Spanish.
      state.extraCountries = "BR";
      state.ip = "BR";
      state.acceptLanguage = "es-AR,es;q=0.9,pt;q=0.5";
      expect(await invitation.generateMetadata(params({ code: fund.inviteCode }))).toEqual({
        title: "Te invitaron a Fútbol de los jueves",
        description: "Sumate al fondo del grupo en TesorerIA.",
        openGraph: {
          type: "website",
          siteName: "TesorerIA",
          locale: "es_AR",
          images: [{ url: "/og/rioplatense.png", width: 1200, height: 630, alt: "TesorerIA: la plata del grupo, sin tesorero." }],
        },
      });
    });
  });

  describe("when the visitor's country is Mexico, which is offered (the site's Open Graph is then the neutral one)", () => {
    const mexico = () => {
      state.ip = "MX";
    };
    const rioplatense = {
      type: "website",
      siteName: "TesorerIA",
      locale: "es_AR",
      images: [{ url: "/og/rioplatense.png", width: 1200, height: 630, alt: "TesorerIA: la plata del grupo, sin tesorero." }],
    };
    const neutral = {
      type: "website",
      siteName: "TesorerIA",
      locale: "es_MX",
      images: [{ url: "/og/neutral.png", width: 1200, height: 630, alt: "TesorerIA: el dinero del grupo, sin tesorero." }],
    };

    it("gives an Argentine fund's invitation its own Open Graph, in Rioplatense, with a copy of today's image", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id] });
      mexico();
      expect(await invitation.generateMetadata(params({ code: fund.inviteCode }))).toEqual({
        title: "Te invitaron a Fútbol de los jueves",
        description: "Sumate al fondo del grupo en TesorerIA.",
        openGraph: rioplatense,
      });
    });

    it("gives an Argentine fund's public view and movements the same", async () => {
      mexico();
      for (const page of [publicView, publicMovements]) {
        expect(await page.generateMetadata(params({ address: FUND.toLowerCase() }))).toEqual({
          title: "Fútbol de los jueves",
          description: "Fútbol de los jueves, en vivo: lo que hay en el fondo, quién pagó la cuota y lo que hizo el agente.",
          openGraph: rioplatense,
        });
      }
    });

    it("leaves an Argentine fund's page in English to the site's, which says it the same way for both countries", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id] });
      mexico();
      state.acceptLanguage = "en-US,en;q=0.9";
      expect(ownOnly(await invitation.generateMetadata(params({ code: fund.inviteCode })))).toEqual({
        title: "You're invited to Fútbol de los jueves",
        description: "Join the group's fund on TesorerIA.",
      });
      expect(ownOnly(await publicView.generateMetadata(params({ address: FUND.toLowerCase() })))).toMatchObject({ title: "Fútbol de los jueves" });
    });

    it("leaves a visitor from Mexico to the site's when Mexico isn't offered: the page is Argentine, as the fund", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id] });
      state.ip = "MX";
      state.mexicoOff = true;
      expect(ownOnly(await invitation.generateMetadata(params({ code: fund.inviteCode })))).toEqual({
        title: "Te invitaron a Fútbol de los jueves",
        description: "Sumate al fondo del grupo en TesorerIA.",
      });
    });

    it("keeps a fund of Mexico's neutral Open Graph, whatever the visitor's country", async () => {
      const ana = await addUser(state.db!, "Ana");
      const fund = await addLiveFund(state.db!, { creatorId: ana.id, address: FUND, members: [ana.id], currency: COUNTRIES.MX.currency.token });
      mexico();
      expect(await invitation.generateMetadata(params({ code: fund.inviteCode }))).toMatchObject({ openGraph: neutral });
      state.country = "MX";
      expect(await publicView.generateMetadata(params({ address: FUND.toLowerCase() }))).toMatchObject({ openGraph: neutral });
    });
  });

  it("leaves an invitation that doesn't exist to the site's title", async () => {
    expect(await invitation.generateMetadata(params({ code: "nope" }))).toEqual({});
  });

  it("names the fund on its public view and on its public movements, said live", async () => {
    for (const page of [publicView, publicMovements]) {
      expect(ownOnly(await page.generateMetadata(params({ address: FUND.toLowerCase() })))).toEqual({
        title: "Fútbol de los jueves",
        description: "Fútbol de los jueves, en vivo: lo que hay en el fondo, quién pagó la cuota y lo que hizo el agente.",
      });
    }
    // The page's own read, in its language: the same one the page makes, kept for 45 seconds.
    expect(state.reads).toEqual([`es:${FUND.toLowerCase()}`, `es:${FUND.toLowerCase()}`]);
  });

  it("gives the public view of a fund of Mexico the neutral image the same way", async () => {
    state.country = "MX";
    for (const page of [publicView, publicMovements]) {
      expect(await page.generateMetadata(params({ address: FUND.toLowerCase() }))).toEqual({
        title: "Fútbol de los jueves",
        description: "Fútbol de los jueves, en vivo: lo que hay en el fondo, quién pagó la cuota y lo que hizo el agente.",
        openGraph: {
          type: "website",
          siteName: "TesorerIA",
          locale: "es_MX",
          images: [{ url: "/og/neutral.png", width: 1200, height: 630, alt: "TesorerIA: el dinero del grupo, sin tesorero." }],
        },
      });
    }
  });

  it("leaves a fund that isn't public, or isn't an address, to the site's title", async () => {
    expect(await publicView.generateMetadata(params({ address: "0x000000000000000000000000000000000000dEaD" }))).toEqual({});
    expect(await publicView.generateMetadata(params({ address: "nope" }))).toEqual({});
    expect(state.reads).toEqual(["es:0x000000000000000000000000000000000000dEaD"]);
  });

  it("titles Crear and Entrar with their headings", async () => {
    expect(ownOnly(await create.generateMetadata({ searchParams: Promise.resolve({}) }))).toEqual({ title: "Crear un fondo" });
    expect(ownOnly(await enter.generateMetadata({ searchParams: Promise.resolve({}) }))).toEqual({ title: "Entrá a tu fondo" });
    state.acceptLanguage = "en";
    expect(ownOnly(await create.generateMetadata({ searchParams: Promise.resolve({}) }))).toEqual({ title: "Create a fund" });
  });
});
