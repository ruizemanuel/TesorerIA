"use client";

import type { Address } from "viem";
import { useMessages } from "../lib/i18n/client";
import { addMemberCalls } from "../lib/vote";
import { OperationButton } from "./operation-button";

export function ProposeMemberButton({ fund, account }: { fund: Address; account: Address }) {
  const m = useMessages();
  return <OperationButton calls={() => addMemberCalls({ fund, account })} operation={{ kind: "propose", fund }} label={m.proposeMember.button} />;
}
