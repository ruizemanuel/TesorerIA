"use client";

import { AREA, FUND_GRID } from "../../../components/fund-grid";
import { useMessages } from "../../../lib/i18n/client";

export default function Loading() {
  const m = useMessages();
  const block = "rounded-2xl bg-line";
  return (
    <div className={`mx-auto grid max-w-[560px] gap-3 p-4 ${FUND_GRID}`} role="status" aria-busy="true" aria-label={m.fund.loading}>
      <div className={`${block} h-44 ${AREA.header}`} />
      <div className={`grid gap-3 lg:gap-4 ${AREA.side}`}>
        <div className={`${block} h-64`} />
        <div className={`${block} h-32 lg:h-[26rem]`} />
      </div>
      <div className={`${block} h-20 ${AREA.rules}`} />
    </div>
  );
}
