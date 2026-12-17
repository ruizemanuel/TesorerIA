import { type Address, getAddress } from "viem";
import { z } from "zod";
import { COUNTRY_CODES, type CountryCode, isCountryCode } from "./countries";
import { hashSchema } from "./schemas";

/** A copied .env.example (`NAME=`) must behave like one without the line. */
const blank = <T extends z.ZodType>(schema: T) => z.preprocess((value) => (value === "" ? undefined : value), schema);

const schema = z
  .object({
    CHAIN_MODE: blank(z.enum(["mainnet", "fork"]).default("mainnet")),
    /** The passkeys' site: fixed once real accounts exist. */
    RP_ID: blank(z.string().min(1)),
    ORIGIN: blank(z.url()),
    SESSION_SECRET: blank(z.string().min(32)),
    DATABASE_URL: blank(z.string().min(1).optional()),
    CELO_RPC_URL: blank(z.url().default("https://forno.celo.org")),
    BASE_RPC_URL: blank(z.url().default("https://mainnet.base.org")),
    PIMLICO_API_KEY: blank(z.string().min(1).optional()),
    PIMLICO_SPONSORSHIP_POLICY_ID: blank(z.string().min(1).optional()),
    AGENT_PRIVATE_KEY: blank(hashSchema.optional()),
    AGENT_SEND: blank(z.enum(["on", "off"]).default("off")),
    HEARTBEAT_SECRET: blank(z.string().min(32).optional()),
    PUBLIC_FUND: blank(
      z
        .string()
        .regex(/^0x[0-9a-fA-F]{40}$/)
        .optional(),
    ),
    KEY_CHANGE_PILOT: blank(
      z
        .string()
        .regex(/^0x[0-9a-fA-F]{40}$/)
        .transform((value): Address => getAddress(value))
        .optional(),
    ),
    CHAT_MODEL: blank(z.string().min(1).optional()),
    CHAT_MEMBER_DAILY_LIMIT: blank(z.coerce.number().int().positive().default(30)),
    CHAT_DAILY_LIMIT: blank(z.coerce.number().int().positive().default(150)),
    CREATE_FUND_DAILY_LIMIT: blank(z.coerce.number().int().positive().default(10)),
    EXTRA_COUNTRIES: blank(
      z
        .string()
        .optional()
        .transform((value, ctx): CountryCode[] => {
          const codes = (value ?? "")
            .split(",")
            .map((code) => code.trim())
            .filter((code) => code !== "");
          if (!codes.every(isCountryCode)) {
            ctx.issues.push({ code: "custom", message: `Must be a comma-separated list of: ${COUNTRY_CODES.join(", ")}`, input: value });
            return [];
          }
          return codes;
        }),
    ),
    /** Set by Vercel on its builds and deployments: there, the fork (an anvil on this machine) is never right. */
    VERCEL: blank(z.string().optional()),
  })
  .refine((settings) => settings.CHAIN_MODE !== "mainnet" || settings.DATABASE_URL !== undefined, {
    path: ["DATABASE_URL"],
    message: "Required when CHAIN_MODE is mainnet",
  })
  .refine((settings) => settings.CHAIN_MODE !== "fork" || settings.VERCEL === undefined, {
    path: ["CHAIN_MODE"],
    message: "fork is for local runs only, never on a Vercel deployment",
  })
  .refine((settings) => settings.EXTRA_COUNTRIES.length === 0 || settings.VERCEL === undefined, {
    path: ["EXTRA_COUNTRIES"],
    message: "EXTRA_COUNTRIES is for local runs only, never on a Vercel deployment",
  })
  .refine((settings) => settings.EXTRA_COUNTRIES.length === 0 || settings.CHAIN_MODE === "fork", {
    path: ["EXTRA_COUNTRIES"],
    message: "EXTRA_COUNTRIES is for local runs on the fork only, never on mainnet",
  })
  .refine((settings) => settings.CHAT_MODEL !== "mock" || settings.CHAIN_MODE === "fork", {
    path: ["CHAT_MODEL"],
    message: "mock is the end-to-end test's scripted model, for the fork only",
  });

export type Env = z.infer<typeof schema>;

/** A bad value names the variable, never its content. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  return schema.parse(source);
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
