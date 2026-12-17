import {
  type AgentContext,
  type AgentSigner,
  type ChainView,
  FUND_FACTORY_BLOCK,
  type FundSnapshot,
  createAgentSigner,
  createChainView,
  readFundEvents,
} from "@tesoreria/agent";
import { forkSigner } from "@tesoreria/agent/fork";
import { eq } from "drizzle-orm";
import { type Hash, type Hex, http } from "viem";
import { baseClient, celoClient, logReader, nodeLogReader } from "./chain";
import type { Db } from "./db/client";
import { funds } from "./db/schema";
import { env } from "./env";
import { completeHistory } from "./history";

/** CELO gas on the fork, which can't decode CIP-64. */
export function agentSigner(): AgentSigner {
  const { AGENT_PRIVATE_KEY, CHAIN_MODE, CELO_RPC_URL } = env();
  if (AGENT_PRIVATE_KEY === undefined) throw new Error("AGENT_PRIVATE_KEY is not set");
  const privateKey = AGENT_PRIVATE_KEY as Hex;
  return CHAIN_MODE === "fork" ? forkSigner(privateKey, http(CELO_RPC_URL)) : createAgentSigner({ privateKey, transport: http(CELO_RPC_URL) });
}

/**
 * Only the funds this web created: anyone can create a fund naming our agent, and that must never cost its gas. A
 * history that doesn't add up to the contract has a hole: the node fills it, or the agent never decides on it, since a
 * missing Reimbursement would let it pay the same ref twice.
 */
export async function agentContext(db: Db, onSent?: AgentContext["onSent"]): Promise<AgentContext> {
  const signer = agentSigner();
  const ours = await db.select({ address: funds.address, createdBlock: funds.createdBlock }).from(funds).where(eq(funds.status, "live"));
  const known = new Set(ours.flatMap((f) => (f.address ? [f.address.toLowerCase()] : [])));
  const blocks = ours.map((f) => f.createdBlock ?? FUND_FACTORY_BLOCK);
  const fromBlock = blocks.reduce((oldest, block) => (block < oldest ? block : oldest), blocks[0] ?? FUND_FACTORY_BLOCK);
  const view = createChainView({ celo: celoClient(), base: baseClient(), logs: logReader(), agent: signer.address, fromBlock });
  const node = nodeLogReader();
  const snapshots = new Map<string, FundSnapshot>();
  const chain: ChainView = {
    ...view,
    funds: async () => (await view.funds()).filter((f) => known.has(f.address.toLowerCase())),
    fund: async (ref) => {
      const snapshot = await view.fund(ref);
      snapshots.set(ref.address.toLowerCase(), snapshot);
      return snapshot;
    },
    events: async (address, toBlock) => {
      const events = await view.events(address, toBlock);
      const snapshot = snapshots.get(address.toLowerCase());
      if (snapshot === undefined || snapshot.block !== toBlock) return events;
      // Throws when even the node doesn't fill the hole: "blocked".
      return completeHistory({ snapshot, events, fromBlock, node: (from, to) => readFundEvents(node, address, from, to) });
    },
  };
  return { chain, signer, now: () => BigInt(Math.floor(Date.now() / 1000)), send: env().AGENT_SEND === "on", onSent };
}

/** When the node can't tell, it counts as in flight. */
export async function agentInFlight(): Promise<boolean> {
  try {
    const { address } = agentSigner();
    const client = celoClient();
    const [pending, latest] = await Promise.all([
      client.getTransactionCount({ address, blockTag: "pending" }),
      client.getTransactionCount({ address, blockTag: "latest" }),
    ]);
    return pending !== latest;
  } catch {
    return true;
  }
}

export async function txStatus(hash: Hash): Promise<"success" | "reverted" | "pending"> {
  try {
    return (await celoClient().getTransactionReceipt({ hash })).status;
  } catch {
    return "pending";
  }
}
