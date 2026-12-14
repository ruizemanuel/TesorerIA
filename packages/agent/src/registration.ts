import { type Address, type Hex, type Log, encodeFunctionData, formatUnits, isAddressEqual, parseAbi, parseEventLogs } from "viem";
import { AGENT_ADDRESS, CELO_CHAIN_ID, FEE_RECIPIENT, FUND_FACTORY, FUND_FACTORY_V2, IDENTITY_REGISTRY } from "./chain";
import { CURRENCIES, FEE_BPS } from "./currencies";
import { LIMITS } from "./limits";

export const identityRegistryAbi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function balanceOf(address owner) view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function getAgentWallet(uint256 agentId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
  "event URIUpdated(uint256 indexed agentId, string newURI, address indexed updatedBy)",
]);

/**
 * Where the registration file is served: this repo's copy on GitHub. Once the agent is registered this URI is
 * fixed on chain: moving packages/agent/registration.json, or renaming the `main` branch, breaks it, and fixing
 * it costs a `setAgentURI` transaction.
 */
export const AGENT_URI = "https://raw.githubusercontent.com/ruizemanuel/TesorerIA/main/packages/agent/registration.json";

/**
 * The agent's avatar, a blue circle with "IA", served next to the registration file. A PNG, so any ERC-721 app can
 * show it. Drawn from packages/agent/design/image.html.
 */
export const AGENT_IMAGE = "https://raw.githubusercontent.com/ruizemanuel/TesorerIA/main/packages/agent/image.png";

/** The agent's ERC-8004 id on Celo, once registered. */
export const AGENT_ID: bigint | null = 9887n;

function amount(value: bigint, decimals: number): string {
  return Number(formatUnits(value, decimals)).toLocaleString("en-US");
}

/** "a", "a or b", "a, b or c": the file's English lists, without a comma before the "or". */
function orList(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
}

/** The ERC-8004 registration file (registration-v1): who the agent is, what it does and its limits. */
export function agentRegistration() {
  // The web creates funds in the currencies it offers: wARS with USDT, and wBRL, wMXN and wCOP without a dollar. The
  // summary names them by hand, and the limits come from the table, for each currency offered.
  const offered = CURRENCIES.filter((currency) => currency.offered);
  const limits = offered
    .map(
      ({ symbol, limits, decimals }) =>
        `${amount(limits.reimbursement, decimals)} ${symbol} per reimbursement and ${amount(limits.dailyReimbursed, decimals)} ${symbol} a day`,
    )
    .join(", or ");
  return {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: "TesorerIA",
    description:
      "TesorerIA runs a group's shared fund on Celo, in Argentine pesos (wARS), Brazilian reais (wBRL), Colombian " +
      "pesos (wCOP) or Mexican pesos (wMXN). Members " +
      "contribute the fund's currency, and in a fund in wARS also USDT, which the agent converts to wARS on Uniswap. " +
      "The agent pays members back for the expense the group agreed on, up to a weekly cap, and turns every other " +
      "payment into a proposal the members vote on. " +
      "At the close of each week it writes the group a summary of who owes what and what happened, for a member " +
      "to share in the group's chat. A contract " +
      `deployed by FundFactory ${FUND_FACTORY} or FundFactoryV2 ${FUND_FACTORY_V2} enforces its limits: it can only ` +
      "pay members, never above the weekly cap, and, in a FundFactoryV2 fund, send the fee the fund sets aside to " +
      `TesorerIA's account, ${FEE_RECIPIENT}, which anyone can do; and it can't change the rules. Each FundFactoryV2 ` +
      `fund sets its own fee, fixed when it's created: new funds are created in FundFactoryV2, today in ${orList(offered.map((currency) => currency.symbol))}, and the ` +
      `app gives them a ${FEE_BPS / 100}% fee, which pays for gas. Its own code adds more, per fund: at most ${limits} ` +
      "(limits in other currencies are set per currency), " +
      `${amount(LIMITS.maxConversionDollar, 0)} USDT per conversion and ` +
      `${amount(LIMITS.maxDailyConvertedDollar, 0)} USDT a day, and ${LIMITS.maxDailyTransactions} transactions a ` +
      `day. Its wallet, ${AGENT_ADDRESS}, pays gas in USDT and tags every transaction with ` +
      "celo_fbe4d00a2cb4.",
    image: AGENT_IMAGE,
    services: [{ name: "web", endpoint: "https://tesoreria.finance" }],
    x402Support: false,
    active: true,
    registrations:
      AGENT_ID === null
        ? []
        : [{ agentId: Number(AGENT_ID), agentRegistry: `eip155:${CELO_CHAIN_ID}:${IDENTITY_REGISTRY}` }],
  };
}

/** packages/agent/registration.json, as `pnpm registration:write` writes it and AGENT_URI must serve it. */
export function registrationFile(): string {
  return `${JSON.stringify(agentRegistration(), null, 2)}\n`;
}

/** `register(AGENT_URI)` on the Identity Registry. */
export function registerData(): Hex {
  return encodeFunctionData({ abi: identityRegistryAbi, functionName: "register", args: [AGENT_URI] });
}

/** The agent id that a registration's receipt logs, from the Identity Registry's `Registered` event. */
export function agentIdFromLogs(logs: Log[]): bigint {
  const registered = parseEventLogs({ abi: identityRegistryAbi, eventName: "Registered", logs }).find((log) =>
    isAddressEqual(log.address, IDENTITY_REGISTRY),
  );
  if (registered === undefined) throw new Error("The receipt has no Registered event from the Identity Registry");
  return registered.args.agentId;
}

/**
 * `setAgentURI(agentId, AGENT_URI)` on the Identity Registry. With the same URI it changes nothing on chain, but its
 * URIUpdated event tells indexers such as 8004scan to read the registration file again after a commit changed it.
 */
export function setAgentUriData(agentId: bigint): Hex {
  return encodeFunctionData({ abi: identityRegistryAbi, functionName: "setAgentURI", args: [agentId, AGENT_URI] });
}

/** The URI update that a receipt logs, from the Identity Registry's `URIUpdated` event. */
export function uriUpdateFromLogs(logs: Log[]): { agentId: bigint; newURI: string; updatedBy: Address } {
  const updated = parseEventLogs({ abi: identityRegistryAbi, eventName: "URIUpdated", logs }).find((log) =>
    isAddressEqual(log.address, IDENTITY_REGISTRY),
  );
  if (updated === undefined) throw new Error("The receipt has no URIUpdated event from the Identity Registry");
  return updated.args;
}
