import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFor } from "../src/lib/client/api";

/** What each ask sent: its path, method and headers. */
function recordAsks() {
  const asks: { path: string; method: string; headers: Headers }[] = [];
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    asks.push({ path, method: init.method ?? "GET", headers: new Headers(init.headers) });
    return Response.json({ ok: true });
  });
  return asks;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFor: the browser's asks to our routes (spec, 6)", () => {
  it("tells every route the page's country, so one that knows no fund answers in that country's Spanish", async () => {
    const asks = recordAsks();
    const api = apiFor("MX");
    await api.post("/api/operations", { kind: "cash-out" });
    await api.get("/api/me");
    await api.del("/api/drafts/x/deploy");
    expect(asks.map(({ path, method, headers }) => [path, method, headers.get("x-page-country")])).toEqual([
      ["/api/operations", "POST", "MX"],
      ["/api/me", "GET", "MX"],
      ["/api/drafts/x/deploy", "DELETE", "MX"],
    ]);
    // A POST still says it carries JSON.
    expect(asks[0]!.headers.get("content-type")).toBe("application/json");
  });

  it("sends an Argentine page's country too", async () => {
    const asks = recordAsks();
    await apiFor("AR").post("/api/auth/challenge");
    expect(asks[0]!.headers.get("x-page-country")).toBe("AR");
  });
});
