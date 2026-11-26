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
    await fundChatTransport(fund, () => "MX")
      .sendMessages({ trigger: "submit-message", chatId: fund, messageId: undefined, messages: [], abortSignal: undefined })
      .catch(() => {}); // the 401 itself is the chat's to show
    expect(asks.map(({ url, headers }) => [url, headers.get("x-page-country")])).toEqual([[`/api/funds/${fund}/chat`, "MX"]]);
  });

  it("reads the page's country on every send: the chat outlives a refresh that corrects it", async () => {
    const sent: (string | null)[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit = {}) => {
      sent.push(new Headers(init.headers).get("x-page-country"));
      return new Response(null, { status: 401 });
    });
    const fund = "0x00000000000000000000000000000000000f00d1";
    let country: "AR" | "MX" = "AR"; // the IP's, while the fund's row couldn't be read
    const transport = fundChatTransport(fund, () => country);
    const send = () =>
      transport.sendMessages({ trigger: "submit-message", chatId: fund, messageId: undefined, messages: [], abortSignal: undefined }).catch(() => {});
    await send();
    country = "MX"; // the fund's, once a refresh read it
    await send();
    expect(sent).toEqual(["AR", "MX"]);
  });
});
