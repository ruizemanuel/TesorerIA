import type { Messages } from "../i18n/messages";
import { isAccountCap, sponsorCapIn } from "../sponsor-cap";

export type ErrorKey =
  | "onItsWay"
  | "cancelled"
  | "generic"
  | "noPasskey"
  | "failed"
  | "wrongPasskey"
  | "notCompleted"
  | "accountSponsorCap"
  | "sponsorCap";

/**
 * The only kind `userMessage` shows: everything else (viem, the bundler, the network, WebAuthn) gets a generic
 * sentence, so no technical word reaches the screen.
 */
export class UserFacingError extends Error {
  override readonly name: string = "UserFacingError";
  readonly key?: ErrorKey;
  constructor(message: string | { key: ErrorKey }, options?: ErrorOptions) {
    super(typeof message === "string" ? message : message.key, options);
    if (typeof message !== "string") this.key = message.key;
  }
}

export class RefusedError extends UserFacingError {
  override readonly name: string = "RefusedError";
  readonly status: number;
  constructor(message: string | { key: ErrorKey }, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * The operation went out but its receipt or its record never came back: it may well land, so nothing sends it again,
 * and a createFund that went out is never called off.
 */
export class OnItsWayError extends UserFacingError {
  override readonly name: string = "OnItsWayError";
  constructor(options?: ErrorOptions) {
    super({ key: "onItsWay" }, options);
  }
}

export function isOnItsWay(error: unknown): error is OnItsWayError {
  return error instanceof OnItsWayError;
}

function isNamed(error: unknown, ...names: string[]): boolean {
  for (let depth = 0; depth < 5 && typeof error === "object" && error !== null; depth++) {
    const { name, cause } = error as { name?: unknown; cause?: unknown };
    if (typeof name === "string" && names.includes(name)) return true;
    error = cause;
  }
  return false;
}

export function wasCancelled(error: unknown): boolean {
  return isNamed(error, "NotAllowedError", "AbortError");
}

/**
 * AA24, viem's `UserOperationSignatureError`: the passkey that signed is not the one the Safe holds now, as after a
 * key change that landed on another phone.
 */
export function wasWrongPasskey(error: unknown): boolean {
  return isNamed(error, "UserOperationSignatureError");
}

/** viem keeps Pimlico's message as its errors' `details`, whatever the HTTP status it came with. */
function sponsorCapOf(error: unknown): string | null {
  for (let depth = 0; depth < 5 && typeof error === "object" && error !== null; depth++) {
    const { details, message, cause } = error as { details?: unknown; message?: unknown; cause?: unknown };
    for (const text of [details, message]) {
      const cap = typeof text === "string" ? sponsorCapIn(text) : null;
      if (cap !== null) return cap;
    }
    error = cause;
  }
  return null;
}

export function userMessage(error: unknown, m: Messages): string {
  if (error instanceof UserFacingError) return error.key === undefined ? error.message : m.errors[error.key];
  if (wasWrongPasskey(error)) return m.errors.wrongPasskey;
  const cap = sponsorCapOf(error);
  if (cap !== null) return isAccountCap(cap) ? m.errors.accountSponsorCap : m.errors.sponsorCap;
  return wasCancelled(error) ? m.errors.cancelled : m.errors.generic;
}

/**
 * When logging in, the browser throws the same error when the person cancels and when this device has no passkey for
 * the site, so it can't be read as a cancel.
 */
export function loginMessage(error: unknown, m: Messages): string {
  return !(error instanceof UserFacingError) && wasCancelled(error) ? m.errors.noPasskey : userMessage(error, m);
}
