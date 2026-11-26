import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Api } from "../src/lib/client/api";
import { LocaleProvider, useApi } from "../src/lib/i18n/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useApi", () => {
  it("asks for the innermost page's country: a Mexican fund's, inside a site that speaks Argentina's", async () => {
    let api: Api | undefined;
    function Asker() {
      api = useApi();
      return null;
    }
    renderToString(
      createElement(LocaleProvider, {
        locale: "es",
        country: "AR",
        children: createElement(LocaleProvider, { locale: "es", country: "MX", children: createElement(Asker) }),
      }),
    );
    const sent: (string | null)[] = [];
    vi.stubGlobal("fetch", async (_path: string, init: RequestInit = {}) => {
      sent.push(new Headers(init.headers).get("x-page-country"));
      return Response.json({});
    });
    await api!.get("/api/me");
    expect(sent).toEqual(["MX"]);
  });
});
