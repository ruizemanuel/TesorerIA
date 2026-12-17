import Link from "next/link";
import type { ComponentProps } from "react";
import type { Address } from "viem";
import { TimelineList } from "./timeline-list";

export function movementsPath(fund: Address, publicView: boolean): string {
  return publicView ? `/f/${fund}/publico/movimientos` : `/f/${fund}/movimientos`;
}

export function LatestMovements({
  items,
  shown,
  href,
  ...list
}: ComponentProps<typeof TimelineList> & {
  shown: number;
  href: string;
}) {
  return (
    <>
      <TimelineList items={items.slice(0, shown)} {...list} />
      {items.length > shown && (
        <Link href={href} className="inline-flex min-h-11 items-center text-[13px] font-bold text-primary">
          {list.m.movements.seeAll}
        </Link>
      )}
    </>
  );
}
