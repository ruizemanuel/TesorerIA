import { personProblem } from "../checks";
import type { Messages } from "../i18n/messages";
import { UserFacingError } from "./errors";

type Person = { name: string; email?: string };

/**
 * What the form can tell is wrong is refused before the passkey is made. Once the account is made, `created` lets the
 * form keep `hasAccount` true, so a retry after a later failure never makes a second passkey, person and account.
 */
export async function withAccount<T>({
  hasAccount,
  person,
  problem,
  createAccount,
  created,
  then,
  m,
}: {
  hasAccount: boolean;
  person: Person;
  problem: string | null;
  createAccount: (person: Person) => Promise<void>;
  created: () => void;
  then: () => Promise<T>;
  m: Messages;
}): Promise<T> {
  const issue = problem ?? (hasAccount ? null : personProblem(person, m));
  if (issue !== null) throw new UserFacingError(issue);
  if (!hasAccount) {
    await createAccount(person);
    created();
  }
  return then();
}
