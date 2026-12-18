import Link from "next/link";
import type { ComponentProps } from "react";
import type { Speech } from "../lib/countries";
import { formatMoney } from "../lib/format";

// Height and padding live in each variant, so the link's 44 px never fights a base class.
// `text-center`: a label that wraps on a narrow phone stays centered, line by line.
const BUTTON = "inline-flex items-center justify-center rounded-full text-center text-[15px] font-semibold disabled:opacity-50";
const VARIANTS = {
  primary: "min-h-12 bg-primary px-5 text-white hover:bg-primary/90",
  secondary: "min-h-12 bg-tint px-5 text-primary hover:bg-tint/70",
  link: "min-h-11 px-0 text-primary underline-offset-4 hover:underline",
} as const;

export type Variant = keyof typeof VARIANTS;

export function Button({ variant = "primary", className = "", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={`${BUTTON} ${VARIANTS[variant]} ${className}`} {...props} />;
}

export function buttonClass(variant: Variant = "primary", className = ""): string {
  return `${BUTTON} ${VARIANTS[variant]} ${className}`;
}

export function ButtonLink({ variant = "primary", className = "", ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={buttonClass(variant, className)} {...props} />;
}

export const FIELD = "min-h-12 w-full rounded-2xl border border-field-line bg-surface px-3";

export function Logo({ className = "" }: { className?: string }) {
  return <span className={`narrow text-[20px] font-extrabold text-primary ${className}`}>TesorerIA</span>;
}

/**
 * An SVG, not the "←" character: a glyph sits where its font puts it (3 px below the button's centre in Encode Sans),
 * while a drawing is centred exactly.
 */
export function BackArrow() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}

export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`rounded-3xl border border-line bg-surface p-5 lg:p-7 ${className}`} {...props} />;
}

export function CardTitle({ className = "", ...props }: ComponentProps<"h2">) {
  return <h2 className={`text-[17px] font-semibold [font-stretch:87%] ${className}`} {...props} />;
}

export type Tone = "default" | "onBrand";

/** Groups of thousands have three digits, so a separator and two digits at the end can only be the cents. */
const CENTS = /^(.*?)([.,]\d{2})$/;

export function amountWidth(text: string): number {
  const cents = CENTS.exec(text)?.[2];
  return cents === undefined ? text.length : text.length - cents.length / 2;
}

export function BigAmount({ text, tone = "default" }: { text: string; tone?: Tone }) {
  const match = CENTS.exec(text);
  if (match === null) return <>{text}</>;
  return (
    <>
      {match[1]}
      <span className={`align-[0.7em] text-[0.5em] tracking-normal ${tone === "onBrand" ? "text-white/75" : "text-muted"}`}>{match[2]}</span>
    </>
  );
}

/** It works in server and browser components, so `speech` comes from the caller. */
export function Money({ units, speech, className = "" }: { units: bigint; speech: Speech; className?: string }) {
  return <span className={`money ${className}`}>{formatMoney(units, speech)}</span>;
}
