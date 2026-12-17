import { useEffect, useState } from "react";
import type { Address } from "viem";
import { ACCOUNT_CHANGED, type AccountTokens, type Balances, accountReader } from "../account-reader";
import { celoBrowserClient } from "./wallet";

/**
 * While `changing`, `balances` is still the one from before the pass, and whoever offers an amount must not offer it.
 * accountReader drops any read begun before a change and makes no routine look while one is awaited, so the first
 * good read after the announcement is the one made after the pass.
 */
export function useAccountBalances(
  account: Address,
  tokens: AccountTokens,
  everyMs: number,
): { balances: Balances | null; failed: boolean; changing: boolean } {
  const { currency, dollar } = tokens; // The caller's object is new each render: the effect depends on what's in it.
  const [balances, setBalances] = useState<Balances | null>(null);
  const [failed, setFailed] = useState(false);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    const reader = accountReader(celoBrowserClient(), account, { currency, dollar }, (read) => {
      if (read === null) {
        setFailed(true);
      } else {
        setBalances(read);
        setFailed(false);
        setChanging(false);
      }
    });
    void reader.look();
    const timer = setInterval(() => void reader.look(), everyMs);
    const onChange = (event: Event) => {
      const block = (event as CustomEvent<unknown>).detail;
      setChanging(true); // Before anything else: the next render must already know the balances are old.
      setFailed(false); // An old failed look says nothing about the read now awaited.
      void reader.changed(typeof block === "bigint" ? block : undefined);
    };
    window.addEventListener(ACCOUNT_CHANGED, onChange);
    return () => {
      reader.stop();
      clearInterval(timer);
      window.removeEventListener(ACCOUNT_CHANGED, onChange);
    };
  }, [account, currency, dollar, everyMs]);
  return { balances, failed, changing };
}
