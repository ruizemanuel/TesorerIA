"use client";

import dynamic from "next/dynamic";
import { useMessages } from "../lib/i18n/client";

function AgentPanelLoading() {
  const m = useMessages();
  return (
    <div role="status" aria-busy="true" aria-label={m.fund.loading} className="flex gap-2">
      <span className="size-8 flex-none rounded-full bg-line" />
      <span className="h-12 flex-1 rounded-[14px] bg-line" />
    </div>
  );
}

/** The AI SDK it needs, some 85 KB compressed, stays out of every fund page's first load. */
export const AgentPanel = dynamic(() => import("./chat-panel").then((module) => module.ChatPanel), {
  loading: AgentPanelLoading,
});
