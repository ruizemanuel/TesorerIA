"use client";

import type { Address } from "viem";
import { useMessages } from "../lib/i18n/client";
import { executeCalls } from "../lib/vote";
import { OperationButton } from "./operation-button";

export function ExecuteButton({ fund, proposalId }: { fund: Address; proposalId: string }) {
  const m = useMessages();
  return (
    <OperationButton calls={() => executeCalls({ fund, proposalId: BigInt(proposalId) })} operation={{ kind: "execute", fund }} label={m.execute.button} />
  );
}
