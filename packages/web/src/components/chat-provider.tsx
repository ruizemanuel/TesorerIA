"use client";

import type { Chat } from "@ai-sdk/react";
import { type ReactNode, createContext, useContext, useEffect, useState } from "react";
import type { ChatUIMessage } from "../lib/chat/tools";
import type { CountryCode } from "../lib/countries";
import { useCountry } from "../lib/i18n/client";

/**
 * Its Chat is made by the panel the first time it opens, which brings the AI SDK with it: this module only holds it, so
 * no page carries the SDK in its first load.
 */
export type FundConversation = {
  fund: string;
  /**
   * The Chat outlives a refresh that corrects it (when the fund's row couldn't be read, the layout speaks the IP's), so
   * its transport reads it on every send.
   */
  country: CountryCode;
  chat: Chat<ChatUIMessage> | null;
  /** The cards whose expense is being loaded right now: a new message must not dismiss them. */
  confirming: Set<string>;
};

const FundChat = createContext<FundConversation | null>(null);

/** The cards being confirmed live here: closing the panel in the middle of a confirmation unmounts the card. */
export function ChatProvider({ fund, children }: { fund: string; children: ReactNode }) {
  const { code } = useCountry();
  const [conversation] = useState<FundConversation>(() => ({ fund, country: code, chat: null, confirming: new Set() }));
  useEffect(() => {
    conversation.country = code;
  }, [conversation, code]);
  return <FundChat value={conversation}>{children}</FundChat>;
}

export function useFundConversation(): FundConversation {
  const conversation = useContext(FundChat);
  if (conversation === null) throw new Error("useFundConversation must be used inside ChatProvider");
  return conversation;
}

export function useConfirmingCards(): Set<string> {
  return useFundConversation().confirming;
}
