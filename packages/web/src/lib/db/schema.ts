import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** wARS and USDT in their smallest units: numeric(78, 0) holds any uint256, and comes back as bigint. */
const units = customType<{ data: bigint; driverData: string }>({
  dataType: () => "numeric(78, 0)",
  toDriver: (value) => value.toString(),
  fromDriver: (value) => BigInt(value),
});

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** Only for reminders (spec, 6); optional. */
  email: text("email"),
  /** The member's Safe, checksummed. The server derives it from the passkey's public key: one per person. */
  account: text("account").notNull().unique(),
  createdAt: createdAt(),
});

export const credentials = pgTable(
  "credentials",
  {
    /** WebAuthn credential id, base64url. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** Uncompressed P-256 key, 0x + x ‖ y: the Safe's owner. A later login doesn't return it (spec, 6). */
    publicKey: text("public_key").notNull(),
    /** The random user.id given to the authenticator (spec, 6): never derived from a name or a mail. */
    userHandle: text("user_handle").notNull(),
    /** The site the passkey belongs to: the browser only offers it there, and signs for that RP ID alone (spec, 9.5). */
    rpId: text("rp_id").notNull(),
    /**
     * `pending` is a new passkey whose key the member's Safe doesn't have yet; it becomes `active` once the chain
     * confirms the swap, and the `active` one it replaces is `retired`. A person has at most one of each (spec, 9.5).
     */
    state: text("state", { enum: ["active", "pending", "retired"] })
      .notNull()
      .default("active"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("credentials_one_active").on(t.userId).where(sql`${t.state} = 'active'`),
    uniqueIndex("credentials_one_pending").on(t.userId).where(sql`${t.state} = 'pending'`),
  ],
);

export const funds = pgTable("funds", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  agreedExpense: text("agreed_expense").notNull(),
  /** Off chain: what each member puts in per week (spec, 4). */
  weeklyFee: units("weekly_fee").notNull(),
  weeklyCap: units("weekly_cap").notNull(),
  balanceCap: units("balance_cap").notNull(),
  /** Chosen right before deploying, when the number of members is known (2 to members − 1). */
  votesRequired: integer("votes_required"),
  creatorId: uuid("creator_id")
    .notNull()
    .references(() => users.id),
  inviteCode: text("invite_code").notNull().unique(),
  status: text("status", { enum: ["draft", "deploying", "live"] })
    .notNull()
    .default("draft"),
  /** Set once the FundFactory created it, checked against the draft. */
  address: text("address").unique(),
  /** The block of its FundCreated: no event of this fund is older. */
  createdBlock: bigint("created_block", { mode: "bigint" }),
  /** The public, read-only view (spec, 9.2): only the real group's fund has it. */
  publicView: boolean("public_view").notNull().default(false),
  /** Whether that view shows first names; if not, "Miembro 1…N". */
  publicNames: boolean("public_names").notNull().default(false),
  /** The contract it runs: 1 is `Fund` (wARS with USDT), 2 is `FundV2` (any wFIAT). A fund that existed before version 2 is 1. */
  version: integer("version").$type<1 | 2>().notNull().default(1),
  /** The token it keeps its money in. The literal is wARS (WARS in the agent package), which drizzle-kit can't load here. */
  currency: text("currency").notNull().default("0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D"),
  createdAt: createdAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    fundId: uuid("fund_id")
      .notNull()
      .references(() => funds.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** The order of the list, like the group's WhatsApp list, and of the members passed to createFund. */
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.fundId, t.userId] })],
);

/**
 * Someone who asked to join a live fund by its link (spec, 9.4): open for JOIN_REQUEST_DAYS from `createdAt`
 * (join-requests.ts), and gone once the chain lists them as a member (admitMembers). Asking again once it expired
 * renews the date; a double tap keeps the one row.
 */
export const joinRequests = pgTable(
  "join_requests",
  {
    fundId: uuid("fund_id")
      .notNull()
      .references(() => funds.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.fundId, t.userId] })],
);

/**
 * "waiting" is for pesos the fund doesn't hold yet; "quota" is for a proposal the agent has none of its weekly ones
 * left for, which it makes when the next week starts (v2). A text column, so a new status needs no migration.
 */
export const EXPENSE_STATUSES = ["new", "sending", "reimbursed", "proposed", "waiting", "quota", "rejected", "blocked"] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey(),
    fundId: uuid("fund_id")
      .notNull()
      .references(() => funds.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** Made by the panel when it opens: a double click or a retry sends the same one (Review Focus 3). */
    clientKey: text("client_key").notNull(),
    /** "give-back": part of what the member contributed, given back to them (spec, 7.3). A text column: no migration. */
    kind: text("kind", { enum: ["agreed", "other", "give-back"] }).notNull(),
    amount: units("amount").notNull(),
    note: text("note").notNull(),
    /** keccak256 of the id: what goes on chain with the reimbursement, and how the agent dedupes it. */
    ref: text("ref").notNull().unique(),
    status: text("status", { enum: EXPENSE_STATUSES }).notNull().default("new"),
    /** The agent's last reason, in English, for whoever reads the logs; the web shows its own sentences. */
    reason: text("reason"),
    /** The agent's transaction, kept as soon as it's sent (`onSent`), and what it was. */
    tx: text("tx"),
    sentAction: text("sent_action", { enum: ["reimburse", "propose-payment"] }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("expenses_user_client_key").on(t.userId, t.clientKey)],
);

/** Every agent decision, with its reason (spec, 8.6). */
export const decisions = pgTable("decisions", {
  id: serial("id").primaryKey(),
  fund: text("fund"),
  expenseId: uuid("expense_id").references(() => expenses.id),
  kind: text("kind").notNull(),
  reason: text("reason").notNull(),
  /** For a skipped conversion: why, as the agent's SkipCode. The timeline says it in its own words (F8). */
  code: text("code"),
  /** The action with its amounts as decimal strings. */
  action: jsonb("action").$type<Record<string, string>>(),
  tx: text("tx"),
  status: text("status"),
  createdAt: createdAt(),
});

/** A member's UserOperation, kept before its receipt (spec, 6): the timeline shows it "en camino". */
export const operations = pgTable("operations", {
  userOpHash: text("user_op_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  /**
   * The fund's address; null for createFund, for a pass to pesos (`cash-out`), which leaves the member's own account,
   * and for a key change (`key-change`), which swaps that account's passkey (spec, 9.5).
   */
  fund: text("fund"),
  /** For `create-fund`: the draft (a `funds` row) it deploys, so a retried deploy finds the operation already sent. */
  draftId: uuid("draft_id").references(() => funds.id),
  kind: text("kind", { enum: ["create-fund", "contribute", "vote", "execute", "cash-out", "propose", "key-change"] }).notNull(),
  /** For a contribution or a pass to pesos: the amount in the token's units. */
  amount: units("amount"),
  /**
   * For a contribution or a pass to pesos: the fund's `currency`, or the `dollar` it also takes. Rows from before the
   * rename say `wars` and `usdt` (a plain text column: nothing was rewritten); only the new names are written.
   */
  token: text("token", { enum: ["currency", "dollar", "wars", "usdt"] }),
  /**
   * For `create-fund`: its EntryPoint nonce, on key 0. One that never came back is released only while the chain
   * still has this nonce, and its resend is pinned to it (funds.ts). Null for other kinds, which take a fresh nonce
   * key each, and in rows from before it was kept (never released).
   */
  nonce: units("nonce"),
  transactionHash: text("transaction_hash"),
  /** The block its receipt names: this member's next reads wait for the node to reach it (read-your-writes, spec 9.2). */
  block: units("block"),
  success: boolean("success"),
  createdAt: createdAt(),
});

/**
 * Each EntryPoint nonce (key 0) the paymaster signed a person's createFund on: at most MAX_CREATE_FUND_NONCES each
 * (create-fund-cap.ts). A nonce lands at most once, so this bounds the createFunds one person gets sponsored, ever.
 */
export const createFundNonces = pgTable(
  "create_fund_nonces",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    nonce: units("nonce").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.nonce] })],
);

/**
 * One message a member sent the chat (spec, 8.2): what its daily caps count, and the tokens it cost. Never what was
 * said: conversations aren't kept.
 */
export const chatMessages = pgTable("chat_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  fundId: uuid("fund_id")
    .notNull()
    .references(() => funds.id),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  /** How the answer ended: the AI SDK's finishReason, "refusal", or "error". Null while it's being written. */
  finish: text("finish"),
  createdAt: createdAt(),
});

export const locks = pgTable("locks", {
  name: text("name").primaryKey(),
  owner: text("owner").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** WeekSummaryFacts (@tesoreria/agent) as JSON: every bigint as its decimal string (week-summaries.ts). */
export type StoredWeekSummary = {
  week: string;
  block: string;
  startsAt: string;
  endsAt: string;
  balance: string;
  dues: { member: string; owed: string }[];
  /** `duesOfTheWeek` is missing from the photos kept before 14/12/2026: their dues are each one's debt in total. */
  duesOfTheWeek?: boolean;
  contributed: string;
  reimbursements: { member: string; amount: string }[];
  /** `givenBack` (spec, 7.3) is missing from the photos kept before 15/11/2026: they read as payments. */
  payments: { member: string; amount: string; note: string; givenBack?: boolean }[];
  joined: string[];
};

/**
 * The agent's photo of a fund's week once it closed (spec, 9.4): what the week's summary says, as it was at the
 * week's last block. One per fund and week, written by the heartbeat (writeWeekSummaries); the web writes its text.
 */
export const weekSummaries = pgTable(
  "week_summaries",
  {
    fundId: uuid("fund_id")
      .notNull()
      .references(() => funds.id),
    /** The contract's week, from 0. */
    week: integer("week").notNull(),
    /** The week's last block, which every value was read at. */
    block: units("block").notNull(),
    facts: jsonb("facts").$type<StoredWeekSummary>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.fundId, t.week] })],
);

/**
 * Each fund's logs, kept so that its history comes from here and only the newest blocks from the node (spec, 8.1):
 * on 3/11 Blockscout's logs fell a day behind, and on 4/11 its getLogs stopped answering. The latest UNKEPT_BLOCKS of
 * each read are never kept (fund-logs.ts), so a reorg can't leave a log here that the chain dropped.
 */
export const fundLogs = pgTable(
  "fund_logs",
  {
    /** The fund's address, lowercase. */
    fund: text("fund").notNull(),
    block: units("block").notNull(),
    transactionHash: text("transaction_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    topics: jsonb("topics").$type<`0x${string}`[]>().notNull(),
    data: text("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.transactionHash, t.logIndex] }), index("fund_logs_fund_block").on(t.fund, t.block)],
);

/** The blocks of each fund kept in fund_logs, both included: every log the fund emitted in them is there. */
export const fundLogRanges = pgTable("fund_log_ranges", {
  /** The fund's address, lowercase. */
  fund: text("fund").primaryKey(),
  fromBlock: units("from_block").notNull(),
  toBlock: units("to_block").notNull(),
});
