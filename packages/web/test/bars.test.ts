import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FundNameRow, TopBar } from "../src/components/bars";
import { es } from "./support/messages";

const FUND = "0x9A74F670F3c59Ae4B8450fdD477b0461b89D2dfD";

describe("The bars over a fund", () => {
  it("write the fund's name semibold, like the app's other titles", () => {
    for (const bar of [FundNameRow, TopBar]) {
      const html = renderToStaticMarkup(createElement(bar, { fundName: "Fútbol de los jueves", address: FUND, m: es }));
      const h1 = html.match(/<h1 class="([^"]*)">Fútbol de los jueves<\/h1>/)?.[1] ?? "";
      expect(h1.split(" ")).toContain("font-semibold");
      expect(h1.split(" ")).not.toContain("font-bold");
    }
  });
});
