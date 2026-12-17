import type { ReactNode } from "react";
import type { FundScreen } from "../lib/read-fund";
import { SummaryPanel } from "./summary-panel";

export function summaryPanels(summaries: FundScreen["weekSummaries"], { shareable }: { shareable: boolean }): Record<string, ReactNode> {
  return Object.fromEntries(summaries.map(({ week, text }) => [String(week), <SummaryPanel text={text} shareable={shareable} />]));
}
