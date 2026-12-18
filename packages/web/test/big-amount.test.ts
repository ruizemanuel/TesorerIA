import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BigAmount, amountWidth } from "../src/components/ui";
import { NBSP } from "../src/lib/format";

const render = (text: string, tone?: "default" | "onBrand") => renderToStaticMarkup(createElement(BigAmount, { text, tone }));

describe("BigAmount: the balance with its cents small", () => {
  it("sets a Spanish amount's cents apart, in grey", () => {
    const html = render(`$${NBSP}146.050,37`);
    expect(html).toContain(`$${NBSP}146.050<span`);
    expect(html).toMatch(/<span class="[^"]*text-muted[^"]*">,37<\/span>/);
  });

  it("sets an English amount's cents apart after the point, not after the thousands' comma", () => {
    const html = render("1,234.56");
    expect(html).toContain("1,234<span");
    expect(html).toContain(">.56</span>");
  });

  it("leaves an amount without cents whole, never reading a group of thousands as cents", () => {
    expect(render(`$${NBSP}10.000`)).toBe(`$${NBSP}10.000`);
  });

  it("writes the cents in white on the brand's blue", () => {
    const html = render(`$${NBSP}146.050,37`, "onBrand");
    expect(html).toMatch(/<span class="[^"]*text-white[^"]*">,37<\/span>/);
    expect(html).not.toContain("text-muted");
  });
});

describe("amountWidth: how many characters wide BigAmount draws an amount", () => {
  it("counts the cents at half, as they're drawn at half size", () => {
    expect(amountWidth(`$${NBSP}146.050,37`)).toBe(10.5);
    expect(amountWidth(`ARS${NBSP}146,050.37`)).toBe(12.5);
  });

  it("counts an amount without cents whole", () => {
    expect(amountWidth(`$${NBSP}10.000`)).toBe(8);
  });
});
