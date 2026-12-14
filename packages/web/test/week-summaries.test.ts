import { type LogReader, POOL, type RawLog, USDT, WARS as WARS_TOKEN, type WeekSummaryFacts, fundAbi } from "@tesoreria/agent";
import { eq } from "drizzle-orm";
import { type Address, type Hash, type Hex, encodeAbiParameters, encodeEventTopics, getAddress, pad, parseAbiParameters, zeroAddress } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../src/lib/db/client";
import { expenses, funds, weekSummaries } from "../src/lib/db/schema";
import { type WeekSummaryDeps, chainWeekSummaryDeps, readFacts, storeFacts, writeWeekSummaries } from "../src/lib/week-summaries";
import { addLiveFund, addUser, randomAccount, testDb } from "./support/db";
import { AGENT, ANA, BETO, BLOCK, CARO, FUND, WARS } from "./support/fixtures";

const OTHER_AGENT = getAddress("0x00000000000000000000000000000000000a6e18");
const START = 1_791_764_388n;

/** The photo the chain would give of `week`: one of each thing, so a stored copy can be compared whole. */
function facts(week: bigint): WeekSummaryFacts {
  return {
    week,
    block: BLOCK + week,
    startsAt: START + week * 604_800n,
    endsAt: START + (week + 1n) * 604_800n,
    balance: 80_000n * WARS,
    dues: [
      { member: ANA, owed: 0n },
      { member: BETO, owed: 10_000n * WARS },
      { member: CARO, owed: 0n },
    ],
    contributed: 20_000n * WARS,
    reimbursements: [{ member: ANA, amount: 45_000n * WARS }],
    payments: [
      { member: CARO, amount: 8_000n * WARS, note: "las pelotas", givenBack: false },
      { member: BETO, amount: 10_000n * WARS, note: "deposité en otro fondo", givenBack: true },
    ],
    joined: [CARO],
    duesOfTheWeek: true,
  };
}

type Status = Awaited<ReturnType<WeekSummaryDeps["status"]>>;
const inWeek = (week: bigint, change: Partial<Status> = {}): Status => ({ week, startTime: START, agent: AGENT, closed: false, ...change });

/** A chain where each fund is as `statuses` says and each week's photo is facts(week); it keeps what it was asked. */
function fakeChain(statuses: Map<Address, Status>, failing = new Set<Address>()) {
  const asked: { fund: Address; week: bigint }[] = [];
  const deps: WeekSummaryDeps = {
    agent: AGENT,
    status: async (fund) => {
      const status = statuses.get(fund);
      if (status === undefined) throw new Error(`No status for ${fund}`);
      return status;
    },
    facts: async (fund, week) => {
      asked.push({ fund: fund.address, week });
      if (failing.has(fund.address)) throw new Error("Blockscout answered HTTP 429");
      return facts(week);
    },
  };
  return { deps, asked };
}

let db: Db;
let anaId: string;
let fundId: string;
let address: Address;

beforeEach(async () => {
  db = await testDb();
  anaId = (await addUser(db, "Ana", ANA)).id;
  address = randomAccount();
  fundId = (await addLiveFund(db, { creatorId: anaId, address, members: [anaId] })).id;
});
afterEach(() => {
  vi.restoreAllMocks();
});

const stored = async () =>
  (await db.select().from(weekSummaries).orderBy(weekSummaries.week)).map((row) => ({
    fundId: row.fundId,
    week: row.week,
    block: row.block,
    facts: readFacts(row.facts),
  }));

describe("writeWeekSummaries: the agent's photo of each week that closes (spec, 9.4)", () => {
  it("keeps the photo of the week that just closed, once, and none during a fund's first week", async () => {
    const statuses = new Map([[address, inWeek(0n)]]);
    const { deps, asked } = fakeChain(statuses);
    await writeWeekSummaries(db, deps);
    expect(await stored()).toEqual([]);

    statuses.set(address, inWeek(3n));
    await writeWeekSummaries(db, deps);
    await writeWeekSummaries(db, deps); // the next heartbeat, still in week 3: the row is there, so nothing is read again
    expect(await stored()).toEqual([{ fundId, week: 2, block: BLOCK + 2n, facts: facts(2n) }]);
    expect(asked).toEqual([{ fund: address, week: 2n }]);
  });

  it("hands the photo the transactions the agent proposed the fund's give-back expenses in, and no other (spec, 7.3)", async () => {
    const { deps } = fakeChain(new Map([[address, inWeek(3n)]]));
    const seen: ReadonlySet<string>[] = [];
    const photo = deps.facts;
    deps.facts = async (fund, week, startTime) => {
      seen.push(fund.giveBackTxs);
      return photo(fund, week, startTime);
    };
    const tx = (n: string) => pad(`0x${n}`, { size: 32 }) as Hash;
    const expense = (kind: "other" | "give-back", proposedIn: Hash | null) => ({
      id: crypto.randomUUID(),
      fundId,
      userId: anaId,
      clientKey: crypto.randomUUID(),
      kind,
      amount: 10_000n * WARS,
      note: "",
      ref: `0x${crypto.randomUUID().replaceAll("-", "").padEnd(64, "0")}`,
      status: "proposed" as const,
      tx: proposedIn,
      sentAction: proposedIn === null ? null : ("propose-payment" as const),
    });
    await db.insert(expenses).values([expense("give-back", tx("A1")), expense("other", tx("B2")), expense("give-back", null)]);
    await writeWeekSummaries(db, deps);
    expect(seen).toEqual([new Set([tx("a1")])]);
  });

  it("after a heartbeat that was down over a week, writes only the last week that closed, and never the one it skipped (Review Focus 1)", async () => {
    const statuses = new Map([[address, inWeek(3n)]]);
    const { deps, asked } = fakeChain(statuses);
    await writeWeekSummaries(db, deps);
    statuses.set(address, inWeek(5n)); // weeks 3 and 4 closed with no heartbeat in between
    await writeWeekSummaries(db, deps);
    await writeWeekSummaries(db, deps);
    expect((await stored()).map((row) => row.week)).toEqual([2, 4]);
    expect(asked.map((a) => a.week)).toEqual([2n, 4n]);
  });

  it("leaves out a closed fund and one that names another agent", async () => {
    for (const status of [inWeek(3n, { closed: true }), inWeek(3n, { agent: OTHER_AGENT })]) {
      const { deps, asked } = fakeChain(new Map([[address, status]]));
      await writeWeekSummaries(db, deps);
      expect(asked).toEqual([]);
    }
    expect(await stored()).toEqual([]);
  });

  it("never looks at a fund that isn't live", async () => {
    const creating = randomAccount();
    const other = await addLiveFund(db, { creatorId: anaId, address: creating, members: [anaId] });
    await db.update(funds).set({ status: "deploying" }).where(eq(funds.id, other.id));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, asked } = fakeChain(new Map([[address, inWeek(1n)]])); // no status for `creating`: asking would log
    await writeWeekSummaries(db, deps);
    expect(asked).toEqual([{ fund: address, week: 0n }]);
    expect(logged).not.toHaveBeenCalled();
  });

  it("goes on with the other funds when one fails, says why in the log, and never throws", async () => {
    const second = randomAccount();
    const secondId = (await addLiveFund(db, { creatorId: anaId, address: second, members: [anaId] })).id;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = fakeChain(new Map([[address, inWeek(3n)], [second, inWeek(1n)]]), new Set([address]));
    await expect(writeWeekSummaries(db, deps)).resolves.toBeUndefined();
    expect((await stored()).map((row) => [row.fundId, row.week])).toEqual([[secondId, 0]]);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("Blockscout answered HTTP 429"));
  });

  it("goes on with the next fund when a stored address is malformed, and says so in the log: it never throws", async () => {
    // The first fund (beforeEach) is read before the broken one and `third` after it, in the order the funds were made.
    const broken = "0xnot-an-address" as Address;
    await addLiveFund(db, { creatorId: anaId, address: broken, members: [anaId] });
    const third = randomAccount();
    const thirdId = (await addLiveFund(db, { creatorId: anaId, address: third, members: [anaId] })).id;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = fakeChain(new Map([[address, inWeek(3n)], [third, inWeek(1n)]]));
    await expect(writeWeekSummaries(db, deps)).resolves.toBeUndefined();
    expect((await stored()).map((row) => [row.fundId, row.week])).toEqual([[thirdId, 0], [fundId, 2]]);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining(`Could not write the week summary of ${broken}`));
    logged.mockRestore();
  });

  it("keeps one row, and logs no failure, when two heartbeats write the same week at once", async () => {
    // The primary key would keep a single row all the same: what shows the conflict is handled is a silent log.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps } = fakeChain(new Map([[address, inWeek(3n)]]));
    await Promise.all([writeWeekSummaries(db, deps), writeWeekSummaries(db, deps)]);
    expect(await stored()).toHaveLength(1);
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("storeFacts and readFacts", () => {
  it("keep every amount and block as a decimal string, plain JSON, and read them back as they were", () => {
    const json = storeFacts(facts(2n));
    expect(JSON.parse(JSON.stringify(json))).toEqual(json);
    expect(json.balance).toBe("80000000000000000000000");
    expect(json.dues[1]).toEqual({ member: BETO, owed: "10000000000000000000000" });
    expect(readFacts(json)).toEqual(facts(2n));
  });

  it("read a payment kept before contributions were given back (15/11/2026) as a payment", () => {
    const json = storeFacts(facts(2n));
    const old = { ...json, payments: json.payments.map(({ member, amount, note }) => ({ member, amount, note })) };
    expect(readFacts(old).payments.map((p) => p.givenBack)).toEqual([false, false]);
  });

  it("reads a photo kept before the weekly dues (14/12/2026) as dues in total, and keeps a new one's as the week's", () => {
    const json = storeFacts(facts(2n));
    const { duesOfTheWeek: _, ...old } = json;
    expect(readFacts(old).duesOfTheWeek).toBe(false);
    expect(readFacts(JSON.parse(JSON.stringify(json))).duesOfTheWeek).toBe(true);
  });
});

describe("chainWeekSummaryDeps: the photo of a week, from the chain", () => {
  /**
   * The fund was created at block CREATED, at its startTime, and the chain makes a block a second. It's one of Celo's L2
   * blocks, as every fund's is: the dues date each contribution with blockTime, which reads none from before them.
   */
  const CREATED = 80_000_000n;
  const timeOf = (block: bigint) => START + (block - CREATED);
  const LATEST = CREATED + 700_000n;
  /** Beto's contribution, in week 0, as the node gives its log. */
  const paidByBeto: RawLog = {
    address: FUND,
    topics: encodeEventTopics({ abi: fundAbi, eventName: "Contribution", args: { member: BETO, token: WARS_TOKEN } }) as Hex[],
    data: encodeAbiParameters(parseAbiParameters("uint256, uint256"), [10_000n * WARS, 10_000n * WARS]),
    blockNumber: CREATED + 500_000n,
    transactionHash: pad("0xbe70", { size: 32 }) as Hash,
    logIndex: 0,
  };
  /** The chain as week 0 closed: Beto put in 10,000 wARS, and that's all. */
  const client = {
    getBlockNumber: async () => LATEST,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({ number: blockNumber, timestamp: timeOf(blockNumber) }),
    multicall: async ({ contracts }: { contracts: { args?: readonly unknown[] }[] }) =>
      contracts.length === 11
        ? [AGENT, false, [ANA, BETO, CARO], 2, 60_000n * WARS, START, 0n, 10_000n * WARS, 450_000n * WARS, 10_000n * WARS, 0n]
        : contracts.map((call) => (call.args?.[0] === BETO ? 10_000n * WARS : 0n)),
    readContract: async ({ functionName }: { functionName: string }) => (functionName === "balanceInWars" ? 10_000n * WARS : 0n),
  } as unknown as Parameters<typeof chainWeekSummaryDeps>[0];
  const fund = { id: "fund", address: FUND, version: 1 as const, createdBlock: CREATED, weeklyFee: 10_000n * WARS, giveBackTxs: new Set<string>() };

  it("counts a contribution Blockscout's history misses, read from the node, so the photo adds up", async () => {
    // 3/11: Blockscout's logs by address were a day behind while its block number was current.
    const blockscout: LogReader = async () => [];
    const node: LogReader = async ({ fromBlock, toBlock }) =>
      paidByBeto.blockNumber >= fromBlock && paidByBeto.blockNumber <= toBlock ? [paidByBeto] : [];

    const photo = await chainWeekSummaryDeps(client, blockscout, AGENT, node).facts(fund, 0n, START);

    expect(photo.contributed).toBe(10_000n * WARS);
    expect(photo.block).toBe(CREATED + 604_799n);
  });

  it("the photo of a v2 week reads balanceInCurrency", async () => {
    // The same week as a version 2 fund, wARS with USDT: FundV2 has no balanceInWars, and asking for it would revert.
    const read: string[] = [];
    const v2 = {
      ...client,
      multicall: async ({ contracts }: { contracts: { functionName: string; args?: readonly unknown[] }[] }) =>
        contracts.length === 16
          ? [AGENT, false, [ANA, BETO, CARO], 2, 60_000n * WARS, START, 0n, 10_000n * WARS, 450_000n * WARS, WARS_TOKEN, USDT, POOL, 25, 0n, 10_000n * WARS, 0n]
          : contracts.map((call) => (call.functionName === "contributed" && call.args?.[0] === BETO ? 10_000n * WARS : 0n)),
      readContract: async ({ functionName }: { functionName: string }) => {
        read.push(functionName);
        if (functionName === "balanceInWars") throw new Error("FundV2 has no balanceInWars");
        return functionName === "balanceInCurrency" ? 12_500n * WARS : 0n;
      },
    } as unknown as Parameters<typeof chainWeekSummaryDeps>[0];
    const reader: LogReader = async ({ fromBlock, toBlock }) =>
      paidByBeto.blockNumber >= fromBlock && paidByBeto.blockNumber <= toBlock ? [paidByBeto] : [];

    const photo = await chainWeekSummaryDeps(v2, reader, AGENT, reader).facts({ ...fund, version: 2 }, 0n, START);

    expect(photo.balance).toBe(12_500n * WARS);
    expect(read).toContain("balanceInCurrency");
    expect(read).not.toContain("balanceInWars");
  });

  it("tells a payment that gave a contribution back, and takes it off the dues, by the transaction of its expense (spec, 7.3)", async () => {
    // Later in week 0, the agent proposed giving Beto back his 10.000 (transaction 0xa1), and a vote executed it (0xa2).
    const proposedIn = pad("0xa1", { size: 32 }) as Hash;
    const raw = (topics: Hex[], data: Hex, block: bigint, transactionHash: Hash, logIndex: number): RawLog => ({
      address: FUND,
      topics,
      data,
      blockNumber: block,
      transactionHash,
      logIndex,
    });
    const logs = [
      paidByBeto,
      raw(
        encodeEventTopics({ abi: fundAbi, eventName: "ProposalCreated", args: { id: 0n, proposer: AGENT } }) as Hex[],
        encodeAbiParameters(parseAbiParameters("uint8, address, address, uint256, string"), [0, BETO, zeroAddress, 10_000n * WARS, "deposité en otro fondo"]),
        CREATED + 500_100n,
        proposedIn,
        0,
      ),
      raw(
        encodeEventTopics({ abi: fundAbi, eventName: "Payment", args: { member: BETO } }) as Hex[],
        encodeAbiParameters(parseAbiParameters("uint256"), [10_000n * WARS]),
        CREATED + 500_200n,
        pad("0xa2", { size: 32 }) as Hash,
        0,
      ),
      raw(encodeEventTopics({ abi: fundAbi, eventName: "ProposalExecuted", args: { id: 0n } }) as Hex[], "0x", CREATED + 500_200n, pad("0xa2", { size: 32 }) as Hash, 1),
    ];
    const reader: LogReader = async ({ fromBlock, toBlock }) => logs.filter((log) => log.blockNumber >= fromBlock && log.blockNumber <= toBlock);
    const withProposal = {
      ...client,
      readContract: async ({ functionName }: { functionName: string }) => (functionName === "proposalCount" ? 1n : client!.readContract({ functionName } as never)),
    } as unknown as Parameters<typeof chainWeekSummaryDeps>[0];
    const photo = (giveBackTxs: Set<string>) => chainWeekSummaryDeps(withProposal, reader, AGENT, reader).facts({ ...fund, giveBackTxs }, 0n, START);

    const marked = await photo(new Set([proposedIn]));
    expect(marked.payments).toEqual([{ member: BETO, amount: 10_000n * WARS, note: "deposité en otro fondo", givenBack: true }]);
    expect(marked.dues).toEqual([
      { member: ANA, owed: 10_000n * WARS },
      { member: BETO, owed: 10_000n * WARS },
      { member: CARO, owed: 10_000n * WARS },
    ]);
    // Without the expense's transaction it's a payment, and Beto's 10.000 count.
    const unmarked = await photo(new Set());
    expect(unmarked.payments[0]?.givenBack).toBe(false);
    expect(unmarked.dues[1]?.owed).toBe(0n);
  });
});
