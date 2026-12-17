import { type LogReader, RPC_LOG_RANGE, rpcLogReader } from "@tesoreria/agent";
import { BaseError, type Chain, type Hash, type PublicClient, type Transport, createPublicClient, getAbiItem, http } from "viem";
import { entryPoint07Abi, entryPoint07Address } from "viem/account-abstraction";
import { base, celo } from "viem/chains";
import { getDb } from "./db/client";
import { env } from "./env";
import { keptLogReader } from "./fund-logs";

// With the chain fixed (not `Chain | undefined`), which is what the wallet package asks of its client.
type ChainClient = PublicClient<Transport, Chain>;

const shared = globalThis as { tesoreriaCelo?: ChainClient; tesoreriaBase?: ChainClient };

export function celoClient(): ChainClient {
  shared.tesoreriaCelo ??= createPublicClient({ chain: celo, transport: retryingBlockOutOfRange(http(env().CELO_RPC_URL)) }) as ChainClient;
  return shared.tesoreriaCelo;
}

/**
 * Without viem's own retries (three more, of up to 10 s each): for a read made while a person waits, which their next
 * tap tries again.
 */
export function quickCeloClient(timeoutMs: number): ChainClient {
  return createPublicClient({ chain: celo, transport: http(env().CELO_RPC_URL, { timeout: timeoutMs, retryCount: 0 }) }) as ChainClient;
}

/** Forno's answer to a request at a block the node that took it doesn't have yet: "block is out of range". */
export const BLOCK_OUT_OF_RANGE = -32019;

function blockByNumber({ method, params }: { method: string; params?: unknown }): boolean {
  return method === "eth_getBlockByNumber" && Array.isArray(params) && typeof params[0] === "string" && params[0].startsWith("0x");
}

/**
 * Forno spreads requests over nodes, and a read at the block one just gave as the latest can reach another a block
 * behind, readable again within 400 ms: a call answers BLOCK_OUT_OF_RANGE, and a block asked for by its number comes
 * back null. viem asks again only on a few codes of its own, and neither is one of them.
 */
export function retryingBlockOutOfRange(transport: Transport, { retries = 3, delayMs = 500 }: { retries?: number; delayMs?: number } = {}): Transport {
  return (config) => {
    const inner = transport(config);
    type Request = typeof inner.request;
    const request = async (args: Parameters<Request>[0], options?: Parameters<Request>[1]): Promise<unknown> => {
      for (let attempt = 0; ; attempt++) {
        try {
          const result = await inner.request(args, options);
          const notThereYet = result === null && blockByNumber(args);
          if (!notThereYet || attempt >= retries) return result;
        } catch (error) {
          const outOfRange = error instanceof BaseError && error.walk((e) => (e as { code?: unknown }).code === BLOCK_OUT_OF_RANGE) !== null;
          if (!outOfRange || attempt >= retries) throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    };
    // It answers whatever `inner` answered, so it keeps inner's typing: kept in a variable, the answer is only unknown.
    return { ...inner, request: request as Request };
  };
}

export function baseClient(): ChainClient {
  shared.tesoreriaBase ??= createPublicClient({ chain: base, transport: http(env().BASE_RPC_URL) }) as ChainClient;
  return shared.tesoreriaBase;
}

export function nodeLogReader(): LogReader {
  return rpcLogReader(celoClient());
}

/**
 * On the fork, the node alone: its blocks are made up, so they're never kept. Blockscout isn't used: its logs fell a
 * day behind, and its getLogs stopped answering.
 */
export function logReader(): LogReader {
  const rpc = nodeLogReader();
  if (env().CHAIN_MODE === "fork") return rpc;
  return keptLogReader({ db: getDb, node: rpc });
}

export type LandedOperation = { userOpHash: Hash; transactionHash: Hash; success: boolean };

export type UserOperationFinder = (query: { userOpHashes: Hash[]; since: Date }) => Promise<LandedOperation | null>;

const userOperationEvent = getAbiItem({ abi: entryPoint07Abi, name: "UserOperationEvent" });
/** Celo makes a block a second: the block an operation was sent in is about this many before the clocks could disagree. */
const CLOCK_MARGIN_BLOCKS = 600n;

/** For when the bundler can't find it: Pimlico's bundler only looks about 2,000 blocks back. */
export function userOperationFinder(client: Pick<PublicClient, "getBlock" | "getLogs">): UserOperationFinder {
  return async ({ userOpHashes, since }) => {
    const latest = await client.getBlock({ blockTag: "latest" });
    const ago = latest.timestamp - BigInt(Math.floor(since.getTime() / 1000));
    const start = latest.number - (ago > 0n ? ago : 0n) - CLOCK_MARGIN_BLOCKS;
    for (let from = start > 0n ? start : 0n; from <= latest.number; from += RPC_LOG_RANGE) {
      const to = from + RPC_LOG_RANGE - 1n < latest.number ? from + RPC_LOG_RANGE - 1n : latest.number;
      const [log] = await client.getLogs({
        address: entryPoint07Address,
        event: userOperationEvent,
        args: { userOpHash: userOpHashes },
        fromBlock: from,
        toBlock: to,
      });
      if (log !== undefined) return { userOpHash: log.args.userOpHash!, transactionHash: log.transactionHash!, success: log.args.success! };
    }
    return null;
  };
}
