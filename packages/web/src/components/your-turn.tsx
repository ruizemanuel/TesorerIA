import type { ComponentProps } from "react";
import { TimelineList } from "./timeline-list";
import { Card, CardTitle } from "./ui";

export function YourTurn(list: ComponentProps<typeof TimelineList>) {
  if (list.items.length === 0) return null;
  return (
    <Card>
      <CardTitle>{list.m.movements.yourTurn}</CardTitle>
      <TimelineList {...list} />
    </Card>
  );
}
