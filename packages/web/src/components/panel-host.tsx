"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useMessages } from "../lib/i18n/client";
import { type PanelState, panelKey, readPanel } from "../lib/panel";
import { Avatar } from "./avatar";
import { Panel } from "./panel";

type Fixed = Exclude<PanelState["kind"], "comprobante" | "resumen">;

export function PanelHost({
  closeHref,
  panels = {},
  receipts,
  summaries = {},
}: {
  closeHref: string;
  panels?: Partial<Record<Fixed, ReactNode>>;
  receipts: Record<string, ReactNode>;
  summaries?: Record<string, ReactNode>;
}) {
  const m = useMessages();
  const state = readPanel(useSearchParams());
  if (state === null) return null;
  const content =
    state.kind === "comprobante"
      ? Object.hasOwn(receipts, state.id)
        ? receipts[state.id]
        : undefined
      : state.kind === "resumen"
        ? Object.hasOwn(summaries, String(state.week))
          ? summaries[String(state.week)]
          : undefined
        : panels[state.kind];
  if (content === undefined) return null;
  // Keyed by what it shows: going from one comprobante (or one week's summary) straight to another opens a fresh dialog.
  const key = panelKey(state);
  const icon = state.kind === "agente" ? <Avatar kind="agent" /> : undefined;
  return (
    <Panel key={key} panel={key} title={m.panels.titles[state.kind]} icon={icon} closeHref={closeHref}>
      {content}
    </Panel>
  );
}
