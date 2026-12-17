import { createMemberAccount } from "@tesoreria/wallet";
import { toWebAuthnAccount } from "viem/account-abstraction";
import type { DeriveAccount } from "./auth";
import { celoClient } from "./chain";

/** The same derivation the browser uses. */
export const deriveAccount: DeriveAccount = async ({ id, publicKey }) => {
  const owner = toWebAuthnAccount({ credential: { id, publicKey } });
  return (await createMemberAccount({ client: celoClient(), owner })).address;
};
