import { sendKeyChange, signPasskeyChallenge } from "@tesoreria/wallet";
import type { Hash, Hex } from "viem";
import type { Api } from "./api";
import { RefusedError, UserFacingError, wasCancelled } from "./errors";
import { createPasskey, freshChallenge } from "./passkey";
import { type Me, celoBrowserClient, memberAccount, memberBundlerClient, recordDone } from "./wallet";

export type KeyChangeStep = "create" | "prove" | "sign" | "confirm";

/**
 * With no pending passkey and none due, nothing: a passkey made now would be one the server refuses, left in the
 * phone's list.
 */
export function keyChangeSteps({ keyChange }: Me): KeyChangeStep[] {
  if (keyChange.onItsWay) return ["confirm"];
  if (keyChange.pending === null) return keyChange.due ? ["create", "sign", "confirm"] : [];
  return keyChange.ready ? ["sign", "confirm"] : ["prove", "sign", "confirm"];
}

/**
 * Once the swap may be out, the answer is never an error that invites sending it again. A `prove` this device can't
 * answer goes back to `create`: the pending passkey is replaced only when no swap to it could have been sent, so the
 * Safe is never left with a key nobody holds.
 */
export async function changeKey(api: Api, me: Me, onStep?: (step: KeyChangeStep) => void): Promise<"changed" | "waiting"> {
  const steps = keyChangeSteps(me);
  if (steps.length === 0) {
    const { rpId } = await freshChallenge(api); // The site the server makes passkeys for: the new one.
    if (me.credential.rpId !== rpId) throw new UserFacingError({ key: "generic" });
    return "changed";
  }
  let publicKey = me.keyChange.pending?.publicKey;
  for (;;) {
    const step = steps.shift() ?? "confirm";
    onStep?.(step);
    switch (step) {
      case "create":
        publicKey = await start(api, me);
        // The server won't start: a change is on its way, or the Safe already holds the pending key. The chain decides.
        if (publicKey === undefined) steps.splice(0, steps.length, "confirm");
        break;
      case "prove":
        if (!(await proves(api, me.keyChange.pending!))) steps.unshift("create");
        break;
      case "sign":
        if (publicKey === undefined) throw new Error("There is no pending passkey to swap the key to");
        await swap(api, me, publicKey);
        break;
      case "confirm":
        return confirm(api);
    }
  }
}

async function start(api: Api, me: Me): Promise<Hex | undefined> {
  const passkey = await createPasskey(api, me.name);
  try {
    return (await api.post<{ publicKey: Hex }>("/api/auth/key", passkey)).publicKey;
  } catch (error) {
    if (error instanceof RefusedError && error.status === 409) return undefined;
    if (error instanceof RefusedError && error.status === 503) throw new UserFacingError({ key: "generic" });
    throw error;
  }
}

/**
 * The browser says the same when the person has no such passkey here as when they dismiss the prompt, so both are
 * false.
 */
async function proves(api: Api, pending: { id: string; rpId: string }): Promise<boolean> {
  const { challenge } = await freshChallenge(api);
  let assertion: Awaited<ReturnType<typeof signPasskeyChallenge>>;
  try {
    assertion = await signPasskeyChallenge({ challenge, credentialId: pending.id, rpId: pending.rpId });
  } catch (error) {
    if (wasCancelled(error)) return false;
    throw error;
  }
  await api.post("/api/auth/key/prove", assertion);
  return true;
}

/**
 * Once it is out, a receipt that doesn't come (the wait runs out, or /api/bundler closes its reads because another tab
 * already confirmed it) is not an error: the chain says what became of it.
 */
async function swap(api: Api, me: Me, publicKey: Hex): Promise<void> {
  const client = celoBrowserClient();
  const account = await memberAccount(me, client);
  let sent = undefined as Hash | undefined;
  let result: Awaited<ReturnType<typeof sendKeyChange>>;
  try {
    result = await sendKeyChange({
      bundlerClient: memberBundlerClient(client),
      account,
      publicKey,
      onSent: async (userOpHash) => {
        sent = userOpHash;
        await api.post("/api/operations", { kind: "key-change", userOpHash }); // /api/bundler records it too: the same row.
      },
    });
  } catch (error) {
    if (sent === undefined) throw error;
    return;
  }
  await recordDone(api, result);
  if (!result.success) throw new UserFacingError({ key: "notCompleted" });
}

/**
 * The swap may have landed after the page that sent it closed, so a page that finds a passkey pending (`resume`) asks
 * the server once to confirm it from the chain.
 */
export async function confirmOnLoad(api: Api, resume: boolean): Promise<boolean> {
  return resume && (await confirm(api)) === "changed";
}

/** Whatever stops the server from answering, the swap is still out: "waiting". */
async function confirm(api: Api): Promise<"changed" | "waiting"> {
  try {
    const { result } = await api.post<{ result: "changed" | "waiting" | "none" }>("/api/auth/key/confirm");
    // "none": nothing is pending any more because another tab, or /api/me, already made the new passkey the active one.
    return result === "waiting" ? "waiting" : "changed";
  } catch {
    return "waiting";
  }
}
