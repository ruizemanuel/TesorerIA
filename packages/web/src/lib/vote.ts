import type { Call } from "@tesoreria/wallet";
import { type Address, encodeFunctionData, zeroAddress } from "viem";
import { isOnItsWay, wasCancelled } from "./client/errors";
import { ProposalAction, memberFundAbi } from "./fund-abi";

type Vote = { fund: Address; proposalId: bigint; completes: boolean };

export function voteCalls({ fund, proposalId, completes }: Vote): Call[] {
  const call = (functionName: "vote" | "execute") => ({
    to: fund,
    data: encodeFunctionData({ abi: memberFundAbi, functionName, args: [proposalId] }),
  });
  return completes ? [call("vote"), call("execute")] : [call("vote")];
}

export function executeCalls({ fund, proposalId }: { fund: Address; proposalId: bigint }): Call[] {
  return [{ to: fund, data: encodeFunctionData({ abi: memberFundAbi, functionName: "execute", args: [proposalId] }) }];
}

/**
 * The proposer's own vote goes with it (Fund.propose). It's the only propose the paymaster pays for, so its second
 * address, amount and note are always these.
 */
export function addMemberCalls({ fund, account }: { fund: Address; account: Address }): Call[] {
  return [
    {
      to: fund,
      data: encodeFunctionData({ abi: memberFundAbi, functionName: "propose", args: [ProposalAction.AddMember, account, zeroAddress, 0n, ""] }),
    },
  ];
}

/**
 * If the vote that completes the count fails with its execution in it (the fund may be short, so the execution reverts
 * and takes the whole operation with it), it is sent alone. Never a second time when the person cancelled the
 * confirmation or the first operation went out and may still land.
 */
export async function castVote(send: (calls: Call[]) => Promise<unknown>, vote: Vote): Promise<void> {
  try {
    await send(voteCalls(vote));
  } catch (first) {
    if (!vote.completes || wasCancelled(first) || isOnItsWay(first)) throw first;
    await send(voteCalls({ ...vote, completes: false }));
  }
}
