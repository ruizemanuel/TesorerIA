import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/lib/env";

const base = {
  RP_ID: "localhost",
  ORIGIN: "http://localhost:3000",
  SESSION_SECRET: "s".repeat(32),
  DATABASE_URL: "memory",
};

/** What parsing says went wrong, or "" if it parsed. */
function problem(source: Record<string, string | undefined>): string {
  try {
    parseEnv(source);
    return "";
  } catch (error) {
    return (error as Error).message;
  }
}

describe("parseEnv", () => {
  it("fills in what has a default", () => {
    expect(parseEnv(base)).toMatchObject({
      CHAIN_MODE: "mainnet",
      CELO_RPC_URL: "https://forno.celo.org",
      BASE_RPC_URL: "https://mainnet.base.org",
      AGENT_SEND: "off",
    });
  });

  it("counts an empty value as missing, so a copied .env.example doesn't fail every route", () => {
    const blank = {
      ...base,
      CHAIN_MODE: "",
      CELO_RPC_URL: "",
      BASE_RPC_URL: "",
      PIMLICO_API_KEY: "",
      PIMLICO_SPONSORSHIP_POLICY_ID: "",
      AGENT_PRIVATE_KEY: "",
      AGENT_SEND: "",
      HEARTBEAT_SECRET: "",
      PUBLIC_FUND: "",
    };
    expect(parseEnv(blank)).toMatchObject({ CHAIN_MODE: "mainnet", CELO_RPC_URL: "https://forno.celo.org", AGENT_SEND: "off" });
    expect(parseEnv(blank).AGENT_PRIVATE_KEY).toBeUndefined();
    expect(parseEnv(blank).PUBLIC_FUND).toBeUndefined();
    expect(problem({ ...base, SESSION_SECRET: "" })).toContain("SESSION_SECRET");
  });

  it("asks for the database on mainnet, and only there", () => {
    expect(problem({ ...base, DATABASE_URL: undefined })).toContain("DATABASE_URL");
    expect(problem({ ...base, DATABASE_URL: "" })).toContain("DATABASE_URL");
    expect(problem({ ...base, DATABASE_URL: undefined, CHAIN_MODE: "fork" })).toBe("");
  });

  it("refuses the fork on a Vercel deployment, where it would point the web at a node that isn't there", () => {
    const message = problem({ ...base, CHAIN_MODE: "fork", VERCEL: "1" });
    expect(message).toContain("CHAIN_MODE");
    expect(message).toContain("deployment");
    expect(problem({ ...base, CHAIN_MODE: "mainnet", VERCEL: "1" })).toBe("");
    expect(problem({ ...base, CHAIN_MODE: "fork", VERCEL: "" })).toBe("");
    expect(problem({ ...base, CHAIN_MODE: "fork" })).toBe("");
  });

  it("reads EXTRA_COUNTRIES as a list of country codes", () => {
    const fork = { ...base, CHAIN_MODE: "fork" };
    expect(parseEnv({ ...fork, EXTRA_COUNTRIES: "MX" }).EXTRA_COUNTRIES).toEqual(["MX"]);
    expect(parseEnv({ ...fork, EXTRA_COUNTRIES: "AR, MX" }).EXTRA_COUNTRIES).toEqual(["AR", "MX"]);
    expect(parseEnv(base).EXTRA_COUNTRIES).toEqual([]);
    expect(parseEnv({ ...base, EXTRA_COUNTRIES: "" }).EXTRA_COUNTRIES).toEqual([]);
    // Peru has a currency in the agent's table, but no table of its own in the web.
    expect(problem({ ...fork, EXTRA_COUNTRIES: "PE" })).toContain("EXTRA_COUNTRIES");
    expect(problem({ ...fork, EXTRA_COUNTRIES: "MX,PE" })).toContain("EXTRA_COUNTRIES");
    expect(problem({ ...fork, EXTRA_COUNTRIES: "Brazil" })).not.toContain("Brazil");
  });

  it("takes BR in EXTRA_COUNTRIES, Brazil having a table", () => {
    const fork = { ...base, CHAIN_MODE: "fork" };
    expect(parseEnv({ ...fork, EXTRA_COUNTRIES: "BR" }).EXTRA_COUNTRIES).toEqual(["BR"]);
    expect(parseEnv({ ...fork, EXTRA_COUNTRIES: "MX, BR" }).EXTRA_COUNTRIES).toEqual(["MX", "BR"]);
  });

  it("takes CO in EXTRA_COUNTRIES, Colombia having a table", () => {
    const fork = { ...base, CHAIN_MODE: "fork" };
    expect(parseEnv({ ...fork, EXTRA_COUNTRIES: "CO" }).EXTRA_COUNTRIES).toEqual(["CO"]);
    expect(parseEnv({ ...fork, EXTRA_COUNTRIES: "MX, CO" }).EXTRA_COUNTRIES).toEqual(["MX", "CO"]);
  });

  it("refuses EXTRA_COUNTRIES on a Vercel deployment, where a country stays off until it's offered in the table", () => {
    const message = problem({ ...base, EXTRA_COUNTRIES: "MX", VERCEL: "1" });
    expect(message).toContain("EXTRA_COUNTRIES");
    expect(message).toContain("deployment");
    expect(problem({ ...base, CHAIN_MODE: "fork", EXTRA_COUNTRIES: "MX", VERCEL: "" })).toBe("");
    expect(problem({ ...base, VERCEL: "1" })).toBe("");
  });

  it("takes EXTRA_COUNTRIES only on the fork: on mainnet a local run would create real funds in a country not yet offered", () => {
    const message = problem({ ...base, EXTRA_COUNTRIES: "MX" });
    expect(message).toContain("EXTRA_COUNTRIES");
    expect(message).toContain("fork");
    expect(problem({ ...base, CHAIN_MODE: "mainnet", EXTRA_COUNTRIES: "AR,MX" })).toContain("EXTRA_COUNTRIES");
    expect(parseEnv({ ...base, CHAIN_MODE: "fork", EXTRA_COUNTRIES: "MX" }).EXTRA_COUNTRIES).toEqual(["MX"]);
    // An empty value is no country at all: fine on mainnet, on the fork and on a deployment.
    for (const where of [{}, { CHAIN_MODE: "fork" }, { VERCEL: "1" }]) {
      expect(problem({ ...base, ...where, EXTRA_COUNTRIES: "" })).toBe("");
      expect(problem({ ...base, ...where, EXTRA_COUNTRIES: " , " })).toBe("");
    }
  });

  it("keeps the agent's kill switch off unless it is exactly 'on'", () => {
    expect(parseEnv({ ...base, AGENT_SEND: "on" }).AGENT_SEND).toBe("on");
    expect(parseEnv({ ...base, AGENT_SEND: "off" }).AGENT_SEND).toBe("off");
    expect(problem({ ...base, AGENT_SEND: "yes" })).toContain("AGENT_SEND");
  });

  it("names a bad variable, never its content", () => {
    const key = `0x${"z".repeat(64)}`;
    const secret = "too-short-secret-value";
    const message = problem({ ...base, AGENT_PRIVATE_KEY: key, SESSION_SECRET: secret });
    expect(message).toContain("AGENT_PRIVATE_KEY");
    expect(message).toContain("SESSION_SECRET");
    expect(message).not.toContain(key);
    expect(message).not.toContain(secret);
  });

  it("leaves the chat off without CHAT_MODEL, with its caps at 30 a member and 150 in all (spec, 8.2)", () => {
    const settings = parseEnv(base);
    expect(settings.CHAT_MODEL).toBeUndefined();
    expect(settings).toMatchObject({ CHAT_MEMBER_DAILY_LIMIT: 30, CHAT_DAILY_LIMIT: 150 });
    expect(parseEnv({ ...base, CHAT_MODEL: "", CHAT_MEMBER_DAILY_LIMIT: "", CHAT_DAILY_LIMIT: "" })).toMatchObject({
      CHAT_MODEL: undefined,
      CHAT_MEMBER_DAILY_LIMIT: 30,
      CHAT_DAILY_LIMIT: 150,
    });
  });

  it("reads the chat's model and caps, and refuses a cap that isn't a whole number above zero", () => {
    expect(
      parseEnv({ ...base, CHAT_MODEL: "anthropic/claude-sonnet-5.5", CHAT_MEMBER_DAILY_LIMIT: "5", CHAT_DAILY_LIMIT: "40" }),
    ).toMatchObject({ CHAT_MODEL: "anthropic/claude-sonnet-5.5", CHAT_MEMBER_DAILY_LIMIT: 5, CHAT_DAILY_LIMIT: 40 });
    expect(problem({ ...base, CHAT_MEMBER_DAILY_LIMIT: "0" })).toMatch(/CHAT_MEMBER_DAILY_LIMIT/);
    expect(problem({ ...base, CHAT_DAILY_LIMIT: "1.5" })).toMatch(/CHAT_DAILY_LIMIT/);
  });

  it("caps the createFunds sponsored in 24 hours among everyone at 10 unless told otherwise, as a whole number above zero (M4)", () => {
    expect(parseEnv(base).CREATE_FUND_DAILY_LIMIT).toBe(10);
    expect(parseEnv({ ...base, CREATE_FUND_DAILY_LIMIT: "" }).CREATE_FUND_DAILY_LIMIT).toBe(10);
    expect(parseEnv({ ...base, CREATE_FUND_DAILY_LIMIT: "40" }).CREATE_FUND_DAILY_LIMIT).toBe(40);
    expect(problem({ ...base, CREATE_FUND_DAILY_LIMIT: "0" })).toMatch(/CREATE_FUND_DAILY_LIMIT/);
    expect(problem({ ...base, CREATE_FUND_DAILY_LIMIT: "2.5" })).toMatch(/CREATE_FUND_DAILY_LIMIT/);
  });

  it("names the account that gets the key change first, or none: an empty value counts as missing", () => {
    expect(parseEnv(base).KEY_CHANGE_PILOT).toBeUndefined();
    expect(parseEnv({ ...base, KEY_CHANGE_PILOT: "" }).KEY_CHANGE_PILOT).toBeUndefined();
    // It comes out checksummed, like the accounts in the database, whatever case it was written in.
    const checksummed = "0x52908400098527886E0F7030069857D2E4169EE7";
    expect(parseEnv({ ...base, KEY_CHANGE_PILOT: checksummed }).KEY_CHANGE_PILOT).toBe(checksummed);
    expect(parseEnv({ ...base, KEY_CHANGE_PILOT: checksummed.toLowerCase() }).KEY_CHANGE_PILOT).toBe(checksummed);
  });

  it("refuses a pilot that isn't an address, naming the variable and not what was written", () => {
    const notAnAddress = "my-own-account";
    const message = problem({ ...base, KEY_CHANGE_PILOT: notAnAddress });
    expect(message).toContain("KEY_CHANGE_PILOT");
    expect(message).not.toContain(notAnAddress);
    expect(problem({ ...base, KEY_CHANGE_PILOT: "0x1234" })).toContain("KEY_CHANGE_PILOT");
  });

  it("takes the scripted model only on the fork: it must never answer on mainnet", () => {
    expect(problem({ ...base, CHAT_MODEL: "mock" })).toMatch(/CHAT_MODEL/);
    expect(parseEnv({ ...base, CHAIN_MODE: "fork", CHAT_MODEL: "mock" }).CHAT_MODEL).toBe("mock");
  });

  it("doesn't know BLOCKSCOUT_API_KEY any more", () => {
    expect(parseEnv({ ...base, BLOCKSCOUT_API_KEY: "proapi_x" })).not.toHaveProperty("BLOCKSCOUT_API_KEY");
  });
});
