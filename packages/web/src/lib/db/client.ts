import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { env } from "../env";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Migrations come from packages/web/drizzle, so the process must run from packages/web. PGlite is loaded only on its
 * own branch, by dynamic import: production on Neon never loads it.
 */
export async function openDb(url: string): Promise<Db> {
  if (url === "memory" || url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const client = new PGlite(url === "memory" ? undefined : url.slice("pglite:".length));
    const db = drizzle({ client, schema });
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    return db as unknown as Db;
  }
  return drizzleNeon({ client: neon(url), schema }) as unknown as Db;
}

/**
 * A batch on Neon, whose HTTP driver has no interactive transactions, and a transaction on PGlite, which has no
 * batches. Either way a statement can't use another's result, only what the database holds when it runs: under READ
 * COMMITTED, a row locked by an earlier statement is read as whoever held it before left it.
 */
export async function inTransaction<T extends unknown[] | []>(
  db: Db,
  build: (tx: Db) => { [K in keyof T]: PromiseLike<T[K]> },
): Promise<T> {
  if ("batch" in db && typeof db.batch === "function") {
    const batch = db.batch as (statements: readonly unknown[]) => Promise<unknown[]>;
    return (await batch.call(db, build(db))) as T;
  }
  return db.transaction(async (tx) => {
    const results: unknown[] = [];
    for (const statement of build(tx as unknown as Db) as readonly PromiseLike<unknown>[]) results.push(await statement);
    return results as T;
  });
}

const shared = globalThis as { tesoreriaDb?: Promise<Db> };

/**
 * One database per process: route handlers and pages may load this module more than once in development. It is
 * DATABASE_URL, required on mainnet, or in memory on the fork.
 */
export function getDb(): Promise<Db> {
  shared.tesoreriaDb ??= openDb(env().DATABASE_URL ?? "memory");
  return shared.tesoreriaDb;
}
