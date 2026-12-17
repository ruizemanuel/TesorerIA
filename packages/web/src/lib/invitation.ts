import { type DraftSummary, MAX_MEMBERS } from "./funds";
import type { Messages } from "./i18n/messages";
import { type JoinState, MAX_OPEN_JOIN_REQUESTS } from "./join-requests";

export type Invitation =
  | { kind: "join" }
  | { kind: "request"; again: boolean; why?: string }
  | { kind: "closed"; why: string; link?: { href: string; label: string } };

/**
 * "Sumarme" only where joinFund would take the person, and no request to join where the fund already has
 * MAX_OPEN_JOIN_REQUESTS from other people, so nobody makes an account for a fund they can't join.
 */
export function invitationFor(
  fund: Pick<DraftSummary, "id" | "status" | "address" | "members">,
  viewerId: string | null,
  m: Messages,
  join: Pick<JoinState, "request" | "proposal"> = { request: null, proposal: null },
  othersWaiting = 0,
): Invitation {
  const isMember = viewerId !== null && fund.members.some((member) => member.userId === viewerId);
  const toFund = (href: string) => (isMember ? { link: { href, label: m.invitation.goToFund } } : {});
  switch (fund.status) {
    case "draft":
      return isMember || fund.members.length < MAX_MEMBERS ? { kind: "join" } : { kind: "closed", why: m.invitation.full };
    case "deploying":
      return { kind: "closed", why: m.invitation.beingCreated, ...toFund(`/f/borrador/${fund.id}`) };
    case "live": {
      if (isMember) return { kind: "closed", why: m.invitation.running, ...(fund.address === null ? {} : toFund(`/f/${fund.address}`)) };
      if (fund.members.length >= MAX_MEMBERS) return { kind: "closed", why: m.funds.liveFull };
      // A proposal made in time goes on in the contract even once the request stopped counting.
      if (join.proposal !== null) return { kind: "closed", why: m.invitation.proposed(join.proposal.proposer, join.proposal.votes, join.proposal.required) };
      if (join.request?.open) return { kind: "closed", why: m.invitation.requested };
      // Even with an expired request of their own: asking again would be refused all the same.
      if (othersWaiting >= MAX_OPEN_JOIN_REQUESTS) return { kind: "closed", why: m.funds.manyRequests };
      return join.request === null ? { kind: "request", again: false } : { kind: "request", again: true, why: m.invitation.expired };
    }
  }
}
