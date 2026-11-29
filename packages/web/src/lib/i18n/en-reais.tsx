import type { ReactNode } from "react";
import { en } from "./en";
import type { Dictionary } from "./es";

/**
 * The English of a page of Brazil (spec, 4): `en` itself, but for the sentences where it says "pesos", which say
 * "reais" here, word for word otherwise. Those that a page of Brazil never shows (Ripio's app, the dollar's tab) say
 * it too, so none says pesos. The portada's rules are the showcase's, an Argentine fund on any country's portada:
 * there the USDT turns into "the fund's currency", true of whichever fund it is.
 */
export const enReais: Dictionary = {
  ...en,
  home: {
    ...en.home,
    lead: "A fund in reais for your group, run by an agent with limits that no one can change alone.",
    steps: (hasDollar: boolean) => [
      "You set up the fund and add your friends with a link.",
      hasDollar
        ? "Each one puts in their weekly dues, in reais from Ripio or in USDT from any exchange."
        : "Each one puts in their weekly dues, in reais from Ripio.",
      "The agent pays back what was agreed, keeps track of who is behind, and everything else is voted on.",
    ],
    rules: {
      ...en.home.rules,
      alone: (expense: string, cap: ReactNode) => (
        <>
          On its own, the agent converts the USDT that comes in to the fund's currency, and pays back “{expense}” up to {cap} a week, always to a member.
        </>
      ),
    },
  },
  timeline: {
    ...en.timeline,
    hold: (usdt: string, why: string) => `I haven't converted ${usdt} to reais yet: ${why}. I'll try again in a few minutes.`,
    holdWhy: {
      ...en.timeline.holdWhy,
      "pool-depth": "the market where I convert them doesn't have enough reais",
    },
    expense: {
      ...en.timeline.expense,
      waiting: (what: string) => `I've saved ${what}: I'll pay it back when the fund has the reais.`,
    },
  },
  fund: {
    ...en.fund,
    cashOut: "Cash out to reais",
  },
  panels: {
    ...en.panels,
    titles: {
      ...en.panels.titles,
      pesos: "Cash out to reais",
    },
  },
  account: {
    ...en.account,
    cashOut: "Cash out to reais with Ripio",
  },
  contribute: {
    ...en.contribute,
    havePesos: "I have reais in Ripio",
    sendAtLeast: (usdt: ReactNode, pesos: ReactNode) => (
      <>
        Send at least {usdt} to your fund account from Binance or any exchange: with that you cover {pesos} at the current price, including what's lost
        converting them to reais.
      </>
    ),
    sendAtLeastMore: (usdt: ReactNode, pesos: ReactNode) => (
      <>
        Send at least {usdt} more to your fund account from Binance or any exchange: with what you already have, you cover {pesos} at the current
        price, including what's lost converting them to reais.
      </>
    ),
    loadWithRipio: "Load reais with Ripio",
  },
  outcome: {
    ...en.outcome,
    waiting: "The fund doesn't have those reais yet: the agent pays you back when they arrive.",
  },
  cashOut: {
    ...en.cashOut,
    passed: (amount: ReactNode, ripioApp: boolean) => (
      <>
        You cashed out {amount} to Ripio. If the address is from Sell with Ripio, the reais reach your bank on their own and Ripio emails you.
        {ripioApp && " If it's from the app, sell them there 1:1."}
      </>
    ),
    sellIntro: (bankAccount: string) =>
      `With Sell with Ripio you enter your ${bankAccount}, and Ripio gives you an address on the Celo network. Paste it here and send: the reais reach your bank.`,
    sellIntroSaved: "With Sell with Ripio the reais go straight to your bank: Ripio gives you an address on the Celo network. Tap Change and paste it here.",
    onItsWay: "Your cash-out to reais is on its way.",
    nothingToPass: "You have no reais in your account to cash out.",
  },
};
