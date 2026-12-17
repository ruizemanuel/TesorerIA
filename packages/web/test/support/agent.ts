import type { AgentSigner, AgentTransaction, ChainView, FundEvent, FundSnapshot } from "@tesoreria/agent";
import { type Hash, pad } from "viem";
import type { MakeContext } from "../../src/lib/agent-runner";
import { AGENT } from "./fixtures";

export const SENT_HASH: Hash = pad("0x7a", { size: 32 });

export function fakeAgent({
  snapshot,
  events = () => [],
  receipt = "success",
  receiptError,
  sendError = () => undefined,
  send = true,
}: {
  snapshot: () => FundSnapshot;
  events?: () => FundEvent[];
  receipt?: "success" | "reverted";
  receiptError?: Error;
  sendError?: () => Error | undefined;
  send?: boolean;
}) {
  const sent: AgentTransaction[] = [];
  const chain: ChainView = {
    gasBalance: async () => 1_000_000n,
    funds: async () => [{ address: snapshot().address, version: snapshot().version }],
    fund: async () => snapshot(),
    events: async () => events(),
    references: async () => {
      throw new Error("no prices in this test");
    },
    quote: async () => {
      throw new Error("no prices in this test");
    },
    receipt: async () => {
      if (receiptError) throw receiptError;
      return receipt;
    },
  };
  const signer: AgentSigner = {
    address: AGENT,
    estimate: async () => ({ gas: 200_000n, maxFeePerGas: 1n, maxCost: 200_000n }),
    send: async (tx) => {
      sent.push(tx);
      const error = sendError();
      if (error) throw error;
      return SENT_HASH;
    },
  };
  const makeContext: MakeContext = async (onSent) => ({ chain, signer, now: () => 1_791_644_400n, send, onSent });
  return { makeContext, sent };
}
