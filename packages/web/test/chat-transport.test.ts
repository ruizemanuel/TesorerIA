import { afterEach, describe, expect, it, vi } from "vitest";
import { fundChatTransport } from "../src/components/chat-panel";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fundChatTransport (spec, 8.2)", () => {
  it("asks the fund's chat route with the page's country, so an expired session is answered in its Spanish", async () => {
    const asks: { url: string; headers: Headers }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      asks.push({ url, headers: new Headers(init.headers) });
      return new Response(null, { status: 401 });
    });
    const fund = "0x00000000000000000000000000000000000f00d1";
    await fundChatTransport(fund, "MX")
      .sendMessages({ trigger: "submit-message", chatId: fund, messageId: undefined, messages: [], abortSignal: undefined })
      .catch(() => {}); // the 401 itself is the chat's to show
    expect(asks.map(({ url, headers }) => [url, headers.get("x-page-country")])).toEqual([[`/api/funds/${fund}/chat`, "MX"]]);
  });
});
