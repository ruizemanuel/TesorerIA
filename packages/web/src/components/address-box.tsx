"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useMessages } from "../lib/i18n/client";
import { Button } from "./ui";

export function NetworkWarning() {
  const m = useMessages();
  return <p className="rounded-[14px] border-2 border-owe bg-owe-tint p-3 text-[15px] font-bold text-owe">{m.network.warning}</p>;
}

export function AddressBox({ address }: { address: string }) {
  const m = useMessages();
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toString(address, { type: "svg", margin: 1, color: { dark: "#1B1F3B", light: "#FFFFFF" } })
      .then((drawn) => live && setSvg(drawn))
      .catch(() => {}); // The address is written out below, so the QR is a convenience.
    return () => {
      live = false;
    };
  }, [address]);
  return (
    <div className="grid gap-3">
      <NetworkWarning />
      {/* The QR is SVG this component generated from the address itself. */}
      <div className="mx-auto size-44 [&>svg]:size-full" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="narrow break-all rounded-[14px] bg-surface p-3 text-center text-[15px] font-semibold [font-variant-numeric:lining-nums_tabular-nums]">
        {address}
      </p>
      <Button
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address);
            setCopied("yes");
          } catch {
            setCopied("failed"); // No permission, or not a secure page: the address is on screen to select.
          }
        }}
      >
        {copied === "yes" ? m.network.copied : m.network.copy}
      </Button>
      <p role="status" className={copied === "failed" ? "text-sm text-owe" : "sr-only"}>
        {copied === "yes" ? m.network.copiedStatus : copied === "failed" ? m.network.copyFailed : ""}
      </p>
    </div>
  );
}
