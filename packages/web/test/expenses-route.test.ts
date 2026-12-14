import { eq } from "drizzle-orm";
import { getAddress } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_LOCK, type MakeContext } from "../src/lib/agent-runner";
import { COUNTRIES } from "../src/lib/countries";
import type { CurrentUser } from "../src/lib/current-user";
import type { Db } from "../src/lib/db/client";
import { acquireLock } from "../src/lib/db/lock";
import { expenses, funds } from "../src/lib/db/schema";
import { amountExamples } from "../src/lib/format";
import { messagesFor } from "../src/lib/i18n/messages";
import { fakeAgent } from "./support/agent";
import { addLiveFund, addUser, testDb } from "./support/db";
import { ANA, BETO, FUND, WARS, snapshot } from "./support/fixtures";

// The route as the server runs it, with the session, the database and the agent's chain standing in.
const state = vi.hoisted(() => ({ user: null as CurrentUser | null, db: null as unknown, makeContext: null as unknown }));
vi.mock("../src/lib/current-user", () => ({ currentUser: async () => state.user }));
vi.mock("../src/lib/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/db/client")>()),
  getDb: async () => state.db,
}));
vi.mock("../src/lib/agent-context", () => ({
  agentContext: (_db: unknown, onSent: Parameters<MakeContext>[0]) => (state.makeContext as MakeContext)(onSent),
  txStatus: async () => "success",
  agentInFlight: async () => false,
}));

const { POST } = await import("../src/app/api/funds/[address]/expenses/route");

let db: Db;
let ana: CurrentUser;
let sent: unknown[];

const asUser = (user: { id: string; name: string; account: string }): CurrentUser => ({ id: user.id, name: user.name, account: getAddress(user.account) });
const expense = (body: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  POST(
    new Request(`http://localhost:3000/api/funds/${FUND}/expenses`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ clientKey: "k1", kind: "agreed", amount: "45.000", note: "la cancha", ...body }),
    }),
    { params: Promise.resolve({ address: FUND }) },
  );

beforeEach(async () => {
  db = await testDb();
  state.db = db;
  ana = asUser(await addUser(db, "Ana", ANA));
  const beto = await addUser(db, "Beto", BETO);
  await addLiveFund(db, { creatorId: ana.id, address: FUND, members: [ana.id, beto.id] });
  state.user = ana;
  const agent = fakeAgent({ snapshot: () => snapshot() });
  state.makeContext = agent.makeContext;
  sent = agent.sent;
});

describe("POST /api/funds/:address/expenses", () => {
  it("answers 401 without a session, 404 outside the fund, and teaches how to write the amount", async () => {
    state.user = null;
    expect((await expense()).status).toBe(401);
    state.user = asUser(await addUser(db, "Dani"));
    expect((await expense()).status).toBe(404);
    state.user = ana;
    const unclear = await expense({ amount: "45,000.50" });
    expect(unclear.status).toBe(400);
    expect(await unclear.json()).toEqual({ error: "No entendimos el monto. Escribilo como 10.000 o 10.000,50." });
    expect(await db.select().from(expenses)).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("reads the amount and answers in the language of the request", async () => {
    const english = (amount: string) =>
      POST(
        new Request(`http://localhost:3000/api/funds/${FUND}/expenses`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: "lang=en" },
          body: JSON.stringify({ clientKey: "k-en", kind: "agreed", amount, note: "the pitch" }),
        }),
        { params: Promise.resolve({ address: FUND }) },
      );
    const refused = await english("45.000");
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "We couldn't read the amount. Write it like 10,000 or 10,000.50." });
    expect((await english("45,000")).ok).toBe(true);
    const [kept] = await db.select().from(expenses);
    expect(kept?.amount).toBe(45_000n * WARS);
    state.user = null;
    expect(await (await english("45,000")).json()).toEqual({ error: "Log in with your passkey." });
    state.user = asUser(await addUser(db, "Dani"));
    expect(await (await english("45,000")).json()).toEqual({ error: "We couldn't find that fund." });
  });

  it("reads a Mexican fund's amount the Mexican way", async () => {
    // A wMXN fund without a dollar, within the agent's cap for it: the fund's row is what says how its amounts are written.
    const MXN = COUNTRIES.MX.currency.token;
    await db.update(funds).set({ version: 2, currency: MXN, balanceCap: 5_000n * WARS }).where(eq(funds.address, FUND));
    const mexican = snapshot({ version: 2, currency: MXN, dollar: null, pool: null, balanceCap: 5_000n * WARS, currencyBalance: 4_000n * WARS });
    state.makeContext = fakeAgent({ snapshot: () => mexican }).makeContext;

    const ok = await expense({ kind: "agreed", amount: "1,000", note: "Cancha" });
    expect(ok.status).toBe(200);
    expect((await db.select().from(expenses)).map((kept) => kept.amount)).toEqual([1_000n * 10n ** 18n]);
    const bad = await expense({ clientKey: "k2", kind: "agreed", amount: "1.000", note: "Cancha" });
    expect(bad.status).toBe(400);
    // The example in Mexico's format and at its scale: its weekly dues (errors.amountFormat).
    expect(await bad.json()).toEqual({ error: "No entendimos el monto. Escríbelo como 100 o 100.50." });
  });

  it("reads a Brazilian fund's amount the Brazilian way", async () => {
    // A wBRL fund without a dollar, within the agent's cap for it: the fund's row is what says how its amounts are written.
    const BRL = COUNTRIES.BR.currency.token;
    await db.update(funds).set({ version: 2, currency: BRL, balanceCap: 1_500n * WARS }).where(eq(funds.address, FUND));
    const brazilian = snapshot({ version: 2, currency: BRL, dollar: null, pool: null, balanceCap: 1_500n * WARS, currencyBalance: 1_000n * WARS });
    state.makeContext = fakeAgent({ snapshot: () => brazilian }).makeContext;

    const ok = await expense({ kind: "agreed", amount: "R$ 135,00", note: "Quadra" });
    expect(ok.status).toBe(200);
    expect((await db.select().from(expenses)).map((kept) => kept.amount)).toEqual([135n * 10n ** 18n]);
    const bad = await expense({ clientKey: "k2", kind: "agreed", amount: "1,000.50", note: "Quadra" }, { "accept-language": "pt-BR" });
    expect(bad.status).toBe(400);
    const m = messagesFor("pt", "BR");
    // The example in Brazil's format and at its scale: its weekly dues, R$ 30 (errors.amountFormat, as the route builds it).
    const { error } = (await bad.json()) as { error: string };
    expect(error).toBe(`${m.expenses.amountUnreadable} ${m.errors.amountFormat(...amountExamples(COUNTRIES.BR.defaults.weeklyFee, m))}`);
    expect(error).toBe("Não entendemos o valor. Digite como 30 ou 30,50.");
    // The same wrong amount from a Spanish browser reads English, with the English Brazil writes: 30 or 30.50.
    const spanish = await expense({ clientKey: "k3", kind: "agreed", amount: "30,50", note: "Quadra" }, { "accept-language": "es-AR", cookie: "lang=es" });
    expect(spanish.status).toBe(400);
    expect(await spanish.json()).toEqual({ error: "We couldn't read the amount. Write it like 30 or 30.50." });
    expect(await db.select().from(expenses)).toHaveLength(1);
  });

  it("reads a Colombian fund's amount the Colombian way", async () => {
    // A wCOP fund without a dollar, within the agent's cap for it: the fund's row is what says how its amounts are written.
    const COP = COUNTRIES.CO.currency.token;
    await db.update(funds).set({ version: 2, currency: COP, balanceCap: 900_000n * WARS }).where(eq(funds.address, FUND));
    const colombian = snapshot({ version: 2, currency: COP, dollar: null, pool: null, balanceCap: 900_000n * WARS, currencyBalance: 600_000n * WARS });
    state.makeContext = fakeAgent({ snapshot: () => colombian }).makeContext;

    const ok = await expense({ kind: "agreed", amount: "$ 90.000", note: "Cancha" });
    expect(ok.status).toBe(200);
    expect((await db.select().from(expenses)).map((kept) => kept.amount)).toEqual([90_000n * 10n ** 18n]);
    const bad = await expense({ clientKey: "k2", kind: "agreed", amount: "90,000.50", note: "Cancha" }, { "accept-language": "es-CO" });
    expect(bad.status).toBe(400);
    const m = messagesFor("es", "CO");
    // The example in Colombia's format and at its scale: its weekly dues, $ 20.000 (errors.amountFormat, as the route builds it).
    const { error } = (await bad.json()) as { error: string };
    expect(error).toBe(`${m.expenses.amountUnreadable} ${m.errors.amountFormat(...amountExamples(COUNTRIES.CO.defaults.weeklyFee, m))}`);
    expect(error).toBe("No entendimos el monto. Escríbelo como 20.000 o 20.000,50.");
    // The same wrong amount from a browser in Portuguese reads English, with the English Colombia writes: 20,000 or 20,000.50.
    const portuguese = await expense({ clientKey: "k3", kind: "agreed", amount: "20.000,50", note: "Cancha" }, { "accept-language": "pt-BR", cookie: "lang=pt" });
    expect(portuguese.status).toBe(400);
    expect(await portuguese.json()).toEqual({ error: "We couldn't read the amount. Write it like 20,000 or 20,000.50." });
    expect(await db.select().from(expenses)).toHaveLength(1);
  });

  it("keeps a contribution given back, which the agent always puts to the vote (spec, 7.3)", async () => {
    const response = await expense({ kind: "give-back", amount: "10.000", note: "deposité en otro fondo" });
    expect(await response.json()).toEqual({ status: "proposed", busy: false });
    const [kept] = await db.select().from(expenses);
    expect(kept).toMatchObject({ kind: "give-back", amount: 10_000n * WARS, note: "deposité en otro fondo", status: "proposed", sentAction: "propose-payment" });
    expect(sent).toHaveLength(1);
  });

  it("answers a retry with the first call's state, keeping one expense and one reimbursement", async () => {
    const first = await expense();
    expect(await first.json()).toEqual({ status: "reimbursed", busy: false });
    const retry = await expense();
    expect(await retry.json()).toEqual({ status: "reimbursed", busy: false });
    expect(await db.select().from(expenses)).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it("asks before keeping the same expense from another tab, and runs nothing until it is confirmed", async () => {
    await expense();
    const [first] = await db.select().from(expenses);
    expect(await (await expense({ clientKey: "k2" })).json()).toEqual({ status: "reimbursed", duplicateOf: first!.id });
    expect(await db.select().from(expenses)).toHaveLength(1);
    expect(sent).toHaveLength(1);

    expect(await (await expense({ clientKey: "k3", confirmDuplicate: true })).json()).toEqual({ status: "reimbursed", busy: false });
    expect(await db.select().from(expenses)).toHaveLength(2);
    expect(sent).toHaveLength(2);
  });

  it("keeps the expense queued when the agent is busy or can't run, and says so", async () => {
    await acquireLock(db, AGENT_LOCK, "someone else", 60_000);
    expect(await (await expense()).json()).toEqual({ status: "new", busy: true });
    expect(sent).toEqual([]);

    const fresh = await testDb();
    state.db = fresh;
    state.user = asUser(await addUser(fresh, "Ana", ANA));
    await addLiveFund(fresh, { creatorId: state.user.id, address: FUND, members: [state.user.id] });
    state.makeContext = async () => {
      throw new Error("AGENT_PRIVATE_KEY is not set");
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await expense();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "new", busy: true });
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("AGENT_PRIVATE_KEY is not set"));
    logged.mockRestore();
    expect(await fresh.select().from(expenses)).toMatchObject([{ status: "new", tx: null }]);
  });
});
