import { type Page, type Request, type Response, type Route, expect, test } from "@playwright/test";
import { type Address, encodeFunctionData, getAddress, zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import {
  HEARTBEAT_SECRET,
  WARS,
  accountOf,
  advanceClock,
  asAccount,
  fundV2,
  fundV2Abi,
  give,
  latestBlock,
  onScreen,
  open,
  operationsGas,
  phone,
  usdtOf,
  warsOf,
} from "./support";

/** FundV2's Action.RemoveMember (contracts/src/FundV2.sol). */
const REMOVE_MEMBER = 2;

/**
 * What credits `net` wARS whole after the fund's 0,25 % fee, to the unit: what Aportar sends for a week (contribute.ts'
 * withFee), and shows rounded up to the centavo.
 */
const withFee = (net: bigint) => (net * 10_000n + 9_975n - 1n) / 9_975n;

/**
 * Prints the gas used by `account`'s one operation from `fromBlock` on, as measured for MAX_CREATE_FUND_GAS and
 * MAX_OPERATION_GAS (src/lib/bundler-proxy.ts).
 */
async function printOperationGas(what: string, account: Address, fromBlock: bigint): Promise<void> {
  const gas = await operationsGas(account, fromBlock);
  expect(gas).toHaveLength(1);
  console.log(`Gas used by ${what}: ${gas[0]}`);
}

/**
 * Waits for the run of the agent that `page` asks for after a member's operation to end, so that the next step finds
 * the agent free. The route answers 202 once it ran (or found the agent busy), and 429 when its once-a-minute limit
 * refuses it: then the page asks once more when the minute ends (askAgentToRun), and that run is waited for too, or it
 * could take the agent from under the next step. Call it before the operation; it resolves with the route's first answer.
 */
function agentRunEnds(page: Page): Promise<number> {
  const isRun = (response: Response) => response.url().endsWith("/api/agent/run");
  const first = page.waitForResponse(isRun, { timeout: 30_000 });
  return (async () => {
    const status = (await first).status();
    if (status === 429) await page.waitForResponse(isRun, { timeout: 90_000 });
    return status;
  })();
}

/** The server renders (React Server Components) a page asks for while `act` runs; a link's prefetch isn't one. */
async function serverRenders(page: Page, act: () => Promise<void>): Promise<string[]> {
  const asked: string[] = [];
  const onRequest = (request: Request) => {
    const headers = request.headers();
    if (headers["rsc"] === "1" && headers["next-router-prefetch"] === undefined) asked.push(request.url());
  };
  page.on("request", onRequest);
  try {
    await act();
  } finally {
    page.off("request", onRequest);
  }
  return asked;
}

test("three friends create a fund, contribute, get the agreed expense back, vote on and execute others, and pass what they got back on to Ripio, and a fourth asks to join the live fund, is voted in, and leaves with her pending USDT", async ({ browser }) => {
  const ana = await phone(await browser.newContext());
  const beto = await phone(await browser.newContext());
  const caro = await phone(await browser.newContext());

  // 1. Ana creates her passkey and the fund; Beto and Caro join by the link.
  await open(ana, "/crear");
  await ana.getByLabel("Tu nombre").fill("Ana");
  await ana.getByLabel("Nombre del fondo").fill("Fútbol de los jueves");
  await ana.getByRole("button", { name: "Crear mi passkey y el fondo" }).click();
  await expect(ana).toHaveURL(/\/f\/borrador\//);
  const invite = (await ana.getByText("/invitacion/").textContent())!.trim();
  for (const [page, name] of [
    [beto, "Beto"],
    [caro, "Caro"],
  ] as const) {
    await open(page, invite);
    await expect(page.getByRole("heading", { name: /Ana te invitó a/ })).toBeVisible();
    await page.getByLabel("Tu nombre").fill(name);
    await page.getByRole("button", { name: "Sumarme" }).click();
    await expect(page).toHaveURL(/\/f\/borrador\//);
  }

  // 2. Ana deploys it, 2 votes of 3, signing with her passkey. It's a FundV2, in wARS with a 0,25 % fee. Its createFund
  // is her first operation, so her Safe is deployed in it.
  const anaAccount = await accountOf(ana);
  await give(anaAccount);
  await ana.reload({ waitUntil: "networkidle" });
  await ana.getByLabel(/Votos necesarios/).selectOption("2");
  const beforeCreating = await latestBlock();
  await ana.getByRole("button", { name: "Crear fondo" }).click();
  await expect(ana).toHaveURL(/\/f\/0x[0-9a-fA-F]{40}$/);
  await expect(onScreen(ana, /^falta pagar/)).toHaveCount(3); // the fund's inicio, with nobody paid yet
  const fund = new URL(ana.url()).pathname;
  const fundAddress = getAddress(fund.slice("/f/".length));
  expect(await fundV2(fundAddress).read.feeBps()).toBe(25);
  expect(await fundV2(fundAddress).read.currency()).toBe(WARS);
  await printOperationGas("Ana's createFund on FundFactoryV2, with her Safe deployed in it", anaAccount, beforeCreating);

  // Ana leaves, and comes back to the fund by entering with her passkey (spec, 11: "entrar"). On the way out, Tu cuenta
  // lists her funds (spec, 9.4 C): this one, marked, and the way to create another; and below them, the link the fund
  // was shared with, to invite someone now that it's live (spec, 9.4 B).
  await open(ana, `${fund}?p=cuenta`);
  const yourFunds = ana.getByRole("dialog", { name: "Tu cuenta" }).getByRole("region", { name: "Tus fondos" });
  await expect(yourFunds.getByText(/^Fútbol de los jueves · estás acá$/)).toBeVisible();
  await expect(yourFunds.getByRole("link", { name: "Crear otro fondo" })).toHaveAttribute("href", "/crear");
  const inviteSomeone = ana.getByRole("dialog", { name: "Tu cuenta" }).getByRole("region", { name: "Invitar a alguien" });
  await expect(inviteSomeone.getByText(invite, { exact: true })).toBeVisible();
  // Salir can't be tapped twice: it stays disabled, saying so, while the logout is on its way. One that fails (held,
  // then answered with a 500 here) gives the button back with the reason, and the next tap logs her out.
  const accountPanel = ana.getByRole("dialog", { name: "Tu cuenta" });
  let answerLogout!: () => void;
  const logoutHeld = new Promise<void>((resolve) => (answerLogout = resolve));
  await ana.route(
    "**/api/auth/logout",
    async (route) => {
      await logoutHeld;
      await route.fulfill({ status: 500 });
    },
    { times: 1 },
  );
  await accountPanel.getByRole("button", { name: "Salir" }).click();
  await expect(accountPanel.getByRole("button", { name: "Saliendo…" })).toBeDisabled();
  answerLogout();
  await expect(accountPanel.getByText("No se pudo completar. Probá de nuevo en un rato.")).toBeVisible();
  await accountPanel.getByRole("button", { name: "Salir" }).click();
  await expect(ana).toHaveURL(/localhost:3000\/$/);
  await ana.goto(fund);
  await expect(ana).toHaveURL(/\/entrar\?next=/);
  await ana.waitForLoadState("networkidle"); // see open()
  await ana.getByRole("button", { name: "Entrar con mi passkey" }).click();
  await expect(ana).toHaveURL(new RegExp(`${fund}$`));
  // The home page takes her back to the last fund she opened.
  await open(ana, "/");
  await expect(ana).toHaveURL(new RegExp(`${fund}$`));

  // 3. Beto contributes 10 USDT, his first operation (his Safe is deployed in it); the run after it converts them, and
  // says they were his. Aportar offers what covers his week (a little over 6 USDT at the fork's price), and he puts in
  // all 10: what goes over is paid ahead.
  const betoAccount = await accountOf(beto);
  await give(betoAccount, { usdt: 10_000_000n });
  await open(beto, `${fund}?p=aportar`);
  await expect(onScreen(beto, /Cubre los \$\s10\.000, al precio de ahora\./)).toBeVisible();
  // It fits the phone: the amount, written large, takes only the room its currency leaves it (spec, 9.7).
  const outside = await beto.getByRole("dialog", { name: "Aportar" }).evaluate((dialog) => {
    const edge = dialog.getBoundingClientRect().right;
    return [...dialog.querySelectorAll("*")].filter((element) => element.getBoundingClientRect().right > edge + 0.5).length;
  });
  expect(outside).toBe(0);
  await beto.getByLabel("Cuánto aportás").fill("10");
  await expect(onScreen(beto, /Son unos \$\s[\d.]+(,\d{1,2})? al precio de ahora\./)).toBeVisible();
  const beforeBetosContribution = await latestBlock();
  await beto.getByRole("button", { name: /Aportar 10\sUSDT/ }).click();
  await expect(beto).toHaveURL(/\?aporte=/);
  await printOperationGas("Beto's contributeDollar of 10 USDT, with his Safe deployed in it", betoAccount, beforeBetosContribution);
  await expect(beto.getByRole("img", { name: "pagó" })).toHaveCount(1); // Beto's; Ana and Caro still owe
  await expect(onScreen(beto, /Estás al día, con \$\s[\d.]+(,\d{1,2})? adelantados\./)).toBeVisible();
  await expect(async () => {
    await beto.goto(`${fund}/movimientos`);
    await expect(onScreen(beto, /Pasé a pesos los 10\sUSDT de Beto/)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 120_000 });
  // Ana's inicio, open all along and never reloaded, catches up by itself (spec, 9.2).
  await expect(ana.getByRole("img", { name: "pagó" })).toHaveCount(1);
  await expect(onScreen(ana, /Pasé a pesos los 10\sUSDT de Beto/)).toBeVisible();
  // With nothing new on the chain, it doesn't ask the server again: a look (one every 15 s) reads only the chain.
  expect(await serverRenders(ana, () => ana.waitForTimeout(20_000))).toEqual([]);

  // 4. Ana contributes her week in wARS: Aportar asks what credits her $ 10.000 whole after the fee, $ 10.025,07, and
  // says the fee it includes. It sends that to the unit, which is what she's given: her account is left with nothing,
  // so step 11 passes on only what the agent pays her back. Aportar opens from her inicio without asking the server again.
  await give(anaAccount, { wars: withFee(10_000n * 10n ** 18n) });
  const openingAportar = await serverRenders(ana, async () => {
    // The header's (the empty timeline has one too).
    await ana.getByRole("link", { name: "Aportar" }).first().click();
    await expect(ana.getByRole("dialog", { name: "Aportar" })).toBeVisible();
  });
  expect(openingAportar).toEqual([]);
  await expect(ana).toHaveURL(/\?p=aportar$/);
  await ana.getByRole("tab", { name: "Tengo pesos en Ripio" }).click();
  await expect(onScreen(ana, /Incluye el 0,25\s% que cubre lo que cuestan las operaciones del fondo: lo demás cuenta como tu aporte\./)).toBeVisible();
  // The run after a contribution must end before Ana's expense, which then finds the agent free (agentRunEnds).
  const runAfterContribution = agentRunEnds(ana);
  const beforeAnasContribution = await latestBlock();
  await ana.getByRole("button", { name: /Aportar \$\s10\.025,07/ }).click();
  await expect(ana).toHaveURL(/\?aporte=/);
  await printOperationGas("Ana's contribute of $ 10.025,07", anaAccount, beforeAnasContribution);
  await expect(ana.getByRole("img", { name: "pagó" })).toHaveCount(2);
  expect([202, 429]).toContain(await runAfterContribution);

  // 5. Ana enters the pitch: the agent pays it back. Its panel closes by its own button and by the browser's back,
  // and opens again, all without the server.
  const closingAndOpening = await serverRenders(ana, async () => {
    const expense = ana.getByRole("dialog", { name: "Cargar un gasto" });
    await ana.getByRole("link", { name: "Cargar gasto" }).click();
    await expect(expense).toBeVisible();
    await ana.getByRole("button", { name: "Volver" }).click();
    await expect(expense).toBeHidden();
    await expect(ana).toHaveURL(new RegExp(`${fund}$`));
    await ana.getByRole("link", { name: "Cargar gasto" }).click();
    await expect(expense).toBeVisible();
    await ana.goBack();
    await expect(expense).toBeHidden();
    await ana.getByRole("link", { name: "Cargar gasto" }).click();
    await expect(expense).toBeVisible();
  });
  expect(closingAndOpening).toEqual([]);
  await ana.getByLabel("Cuánto pagaste").fill("5.000");
  await ana.getByLabel("Nota (opcional)").fill("la cancha del jueves");
  await ana.getByRole("button", { name: "Cargar el gasto" }).click();
  await expect(ana.getByText("Listo: el agente te devolvió la plata.")).toBeVisible();
  await expect(onScreen(ana, /Le devolví \$\s5\.000 a Ana/)).toBeVisible(); // the inicio behind the panel, refreshed
  await ana.goto(`${fund}/movimientos`);
  await expect(onScreen(ana, /Le devolví \$\s5\.000 a Ana por la cancha/)).toBeVisible();

  // 6. Caro enters another expense: the agent proposes it.
  await open(caro, `${fund}?p=gasto`);
  await caro.getByLabel("Otro gasto (se vota)").check();
  await caro.getByLabel("Cuánto pagaste").fill("3.000");
  await caro.getByLabel("Nota (opcional)").fill("la pelota nueva");
  await caro.getByRole("button", { name: "Cargar el gasto" }).click();
  await expect(caro.getByText(/el agente lo propuso/)).toBeVisible();

  // 7. Ana votes (1 of 2); Beto's vote completes the count and executes it in the same operation. Each vote fires a
  // run of the agent that nobody waits for: the expenses of step 8 must find the agent free (agentRunEnds).
  await open(ana, `${fund}/movimientos`);
  const runAfterAnasVote = agentRunEnds(ana);
  await ana.getByRole("button", { name: "Votar" }).click();
  await expect(onScreen(ana, "Votaste")).toBeVisible();
  await open(beto, `${fund}/movimientos`);
  const runAfterBetosVote = agentRunEnds(beto);
  await beto.getByRole("button", { name: "Votar" }).click();
  await expect(onScreen(beto, /El fondo le pagó \$\s3\.000 a Caro/)).toBeVisible();
  await expect(onScreen(beto, /pelota nueva\. Se aprobó\./)).toBeVisible();
  await Promise.all([runAfterAnasVote, runAfterBetosVote]);

  // 8. Two more of Caro's expenses, $ 12.000 each: the fund can pay one of them, not both. The first is approved and
  // paid; the vote that completes the second can't pay it, so it goes alone, and the proposal waits for pesos. The
  // agent's proposals of the week, shared among the members, leave her room for these and her give-back in step 9.
  for (const note of ["el asado", "las camisetas"]) {
    await open(caro, `${fund}?p=gasto`);
    await caro.getByLabel("Otro gasto (se vota)").check();
    await caro.getByLabel("Cuánto pagaste").fill("12.000");
    await caro.getByLabel("Nota (opcional)").fill(note);
    await caro.getByRole("button", { name: "Cargar el gasto" }).click();
    // The second has the kind and the amount of one she loaded a few minutes before: the panel asks if it is another.
    if (note === "las camisetas") await caro.getByRole("button", { name: "Sí, es otro" }).click();
    await expect(caro.getByText(/el agente lo propuso/)).toBeVisible();
  }
  const proposal = (page: typeof ana, note: string) => page.getByRole("listitem").filter({ hasText: note });
  await open(ana, `${fund}/movimientos`);
  for (const note of ["el asado", "las camisetas"]) {
    await proposal(ana, note).getByRole("button", { name: "Votar" }).click();
    await expect(proposal(ana, note).getByText("Votaste")).toBeVisible();
  }
  await open(beto, `${fund}/movimientos`);
  await proposal(beto, "el asado").getByRole("button", { name: "Votar" }).click();
  await expect(onScreen(beto, /el asado\. Se aprobó\./)).toBeVisible();
  await proposal(beto, "las camisetas").getByRole("button", { name: "Votar" }).click();
  await expect(onScreen(beto, /las camisetas\. Tiene los votos, pero al fondo le faltan/)).toBeVisible();
  await expect(beto.getByRole("button", { name: "Ejecutar" })).toHaveCount(0);

  // 9. Caro puts in her week, $ 10.025,07 with the fee as Ana's (her first operation: her Safe is deployed in it), and
  // Ana executes the proposal that was waiting.
  const caroAccount = await accountOf(caro);
  await give(caroAccount, { wars: withFee(10_000n * 10n ** 18n) });
  await open(caro, `${fund}?p=aportar`);
  await caro.getByRole("tab", { name: "Tengo pesos en Ripio" }).click();
  const beforeCarosContribution = await latestBlock();
  await caro.getByRole("button", { name: /Aportar \$\s10\.025,07/ }).click();
  await expect(caro).toHaveURL(/\?aporte=/);
  await printOperationGas("Caro's contribute of $ 10.025,07, with her Safe deployed in it", caroAccount, beforeCarosContribution);
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /las camisetas\. Tiene los votos: falta ejecutarla\./)).toBeVisible();
  await proposal(ana, "las camisetas").getByRole("button", { name: "Ejecutar" }).click();
  await expect(onScreen(ana, /las camisetas\. Se aprobó\./)).toBeVisible();
  await expect(onScreen(ana, /El fondo le pagó \$\s12\.000 a Caro/)).toHaveCount(2);

  // Caro then asks for $ 1.000 of it back (spec, 7.3): the panel asks how much and why, the agent always puts it to the
  // vote, and once Ana's and Beto's votes give it back, Caro owes it again. The runs after the votes must end before
  // Beto's chat in step 10 (see 7).
  await open(caro, `${fund}?p=gasto`);
  await caro.getByLabel("Devolverme un aporte (se vota)").check();
  await caro.getByLabel("Cuánto te devolvemos").fill("1.000");
  await caro.getByLabel("¿Por qué?").fill("puse de más");
  await caro.getByRole("button", { name: "Pedir la devolución" }).click();
  await expect(caro.getByText("El agente propuso devolvértelo y ahora lo vota el grupo.")).toBeVisible();
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /^Propuse devolverle \$\s1\.000 de su aporte a Caro \(puse de más\)\./)).toBeVisible();
  const runAfterAnasGiveBackVote = agentRunEnds(ana);
  await proposal(ana, "puse de más").getByRole("button", { name: "Votar" }).click();
  await expect(proposal(ana, "puse de más").getByText("Votaste")).toBeVisible();
  await open(beto, `${fund}/movimientos`);
  const runAfterBetosGiveBackVote = agentRunEnds(beto);
  await proposal(beto, "puse de más").getByRole("button", { name: "Votar" }).click();
  await expect(onScreen(beto, /El fondo le devolvió \$\s1\.000 de su aporte a Caro: la propuesta se aprobó\./)).toBeVisible();
  await Promise.all([runAfterAnasGiveBackVote, runAfterBetosGiveBackVote]);
  await open(caro, fund);
  await expect(onScreen(caro, /^Esta semana te falta pagar \$\s1\.000\./)).toBeVisible();

  // 10. Beto asks the agent (the scripted model on the fork), then tells it he paid for new balls: he confirms the
  // card, and the agent proposes it. The conversation outlasts closing the panel (spec, 9.2).
  await open(beto, fund);
  await beto.getByRole("link", { name: "Agente" }).click();
  await expect(beto.getByText("Hola, Beto. Preguntame lo que quieras del fondo.")).toBeVisible();
  await beto.getByRole("button", { name: "¿Quién debe esta semana?" }).click();
  await expect(beto.getByText("Soy el agente de prueba: en el fork no hay modelo.")).toBeVisible();
  await beto.getByPlaceholder("Escribí tu pregunta").fill("Pagué $ 5.000 de pelotas nuevas");
  await beto.getByRole("button", { name: "Enviar" }).click();
  await expect(beto.getByText("Se vota: necesita 2 de 3 votos.")).toBeVisible();
  // The card refreshes the page under it. With the server slow to answer that refresh, closing the panel and opening
  // it again must open it, with the conversation: Next's router, left alone, held both behind the refresh and then
  // reloaded the page, or kept the panel closed.
  const slowServerRenders = async (route: Route) => {
    if (route.request().headers()["rsc"] === "1") await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.continue();
  };
  await beto.route("**/*", slowServerRenders);
  await beto.getByRole("button", { name: "Confirmar" }).click();
  await expect(beto.getByText(/el agente lo propuso y ahora lo vota el grupo/)).toBeVisible();
  await beto.getByRole("button", { name: "Volver" }).click();
  await beto.getByRole("link", { name: "Agente" }).click();
  await expect(beto.getByRole("dialog", { name: "Agente" }).getByText(/el agente lo propuso y ahora lo vota el grupo/)).toBeVisible();
  await beto.unrouteAll({ behavior: "wait" }); // a render still held goes on, slowly
  // It outlasts the move to Movimientos too (spec, 9.2), and on a desktop's width, where the bottom bar hides, the
  // floating button takes Beto from there back to it.
  await beto.getByRole("button", { name: "Volver" }).click();
  await beto.getByRole("link", { name: "Movimientos", exact: true }).click();
  await expect(beto).toHaveURL(new RegExp(`${fund}/movimientos$`));
  await expect(onScreen(beto, /Pelotas nuevas/)).toBeVisible();
  await beto.setViewportSize({ width: 1280, height: 800 });
  await beto.getByRole("link", { name: "Preguntale al agente" }).click();
  await expect(beto.getByRole("dialog", { name: "Agente" }).getByText(/el agente lo propuso y ahora lo vota el grupo/)).toBeVisible();
  // A reload with the panel open starts a new conversation: the panel the server sends must take over in the browser
  // without errors (the empty `errors` below), and answer.
  const errors: string[] = [];
  beto.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  beto.on("pageerror", (error) => errors.push(error.message));
  await open(beto, `${fund}?p=agente`);
  const agent = beto.getByRole("dialog", { name: "Agente" });
  await expect(agent.getByText("Hola, Beto. Preguntame lo que quieras del fondo.")).toBeVisible();
  await agent.getByRole("button", { name: "¿Quién debe esta semana?" }).click();
  await expect(agent.getByText("Soy el agente de prueba: en el fork no hay modelo.")).toBeVisible();
  expect(errors).toEqual([]);

  // 11. Ana passes the $ 5.000 the agent paid her back (step 5) on to Ripio (spec, 9.2): part of it from "Tu cuenta",
  // pasting the address with the spaces a copy brings; the rest from the inicio's line, after a reload, to the
  // address her browser remembered. A fresh address stands in for her Ripio one. The passes go through /api/bundler
  // like any operation, so the server's check runs too.
  const ripio = privateKeyToAddress(generatePrivateKey());
  await open(ana, fund);
  await ana.getByRole("link", { name: "Tu cuenta" }).click();
  const account = ana.getByRole("dialog", { name: "Tu cuenta" });
  await expect(account.getByText(/\$\s5\.000/)).toBeVisible();
  await account.getByRole("link", { name: "Pasar a pesos con Ripio" }).click();
  const pesos = ana.getByRole("dialog", { name: "Pasar a pesos" });
  // Ripio's own sale, for what she holds: it ends in the Celo address she pastes here (the app's deposit one works too).
  await expect(pesos.getByRole("link", { name: "Vender con Ripio" })).toHaveAttribute(
    "href",
    "https://ramp.ripio.com/offramp?country=AR&chain=42220&token=WARS&amount=5000",
  );
  await pesos.getByLabel("Tu dirección de Ripio").fill(`  ${ripio} `);
  await pesos.getByLabel("Cuánto pasás").fill("2.000");
  await pesos.getByRole("button", { name: /Pasar \$\s2\.000 a Ripio/ }).click();
  await expect(pesos.getByText(/Pasaste \$\s2\.000 a Ripio/)).toBeVisible();
  expect(await warsOf(ripio)).toBe(2_000n * 10n ** 18n);
  // After the pass the panel reads the account again and offers the $ 3.000 left. The race that could show the old
  // balance needs a node that lags behind the pass's block, which a single anvil node can't produce:
  // test/account-reader.test.ts covers it.
  await expect(pesos.getByRole("button", { name: /Pasar \$\s3\.000 a Ripio/ })).toBeVisible();
  await expect(pesos.getByText(ripio)).toBeVisible();
  await pesos.getByRole("button", { name: "Volver" }).click();
  await expect(onScreen(ana, /En tu cuenta tenés \$\s3\.000/)).toBeVisible();
  await open(ana, fund);
  await ana.getByRole("link", { name: "Pasar a pesos", exact: true }).click();
  await expect(pesos.getByText("A tu cuenta de Ripio")).toBeVisible();
  await expect(pesos.getByText(ripio)).toBeVisible();
  // With an address remembered, Ripio's own sale is still offered (6/11): the remembered one may be the app's.
  await expect(pesos.getByRole("link", { name: "Vender con Ripio" })).toHaveAttribute(
    "href",
    "https://ramp.ripio.com/offramp?country=AR&chain=42220&token=WARS&amount=3000",
  );
  await pesos.getByRole("button", { name: /Pasar \$\s3\.000 a Ripio/ }).click();
  await expect(pesos.getByText(/Pasaste \$\s3\.000 a Ripio/)).toBeVisible();
  expect(await warsOf(ripio)).toBe(5_000n * 10n ** 18n);
  expect(await warsOf(await accountOf(ana))).toBe(0n); // all of it, to the last unit
  await expect(pesos.getByText("No tenés pesos en tu cuenta para pasar.")).toBeVisible();

  // 12. Ana switches to English from "Tu cuenta" (the panel stays open, now in English), sees her fund and its activity
  // in English, and switches back. The language is remembered: every page after a switch is a fresh navigation.
  await open(ana, `${fund}?p=cuenta`);
  await account.getByRole("button", { name: "English" }).click();
  const yourAccount = ana.getByRole("dialog", { name: "Your account" });
  await expect(yourAccount).toBeVisible();
  await expect(ana.locator("html")).toHaveAttribute("lang", "en");
  await yourAccount.getByRole("button", { name: "Back" }).click(); // the panel's back arrow, read out in English now
  await expect(yourAccount).toBeHidden();
  await expect(onScreen(ana, "In the fund")).toBeVisible();
  await expect(onScreen(ana, /^You're up to date/)).toBeVisible();
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /I paid Ana back ARS\s5,000/)).toBeVisible();
  await open(ana, `${fund}?p=cuenta`);
  await yourAccount.getByRole("button", { name: "Español" }).click();
  await expect(account).toBeVisible();
  await expect(ana.locator("html")).toHaveAttribute("lang", "es-AR");
  await open(ana, fund);
  await expect(onScreen(ana, "En el fondo")).toBeVisible();

  // 13. Dani asks to join the fund, now live, by the same link (spec, 9.4). Ana proposes her from Movimientos, which is
  // her vote too, and Beto's vote completes the count and adds her in the same operation. Dani then reaches the fund
  // from her invitation, and owes this week's dues: she joined in it.
  const dani = await phone(await browser.newContext());
  await open(dani, invite);
  await expect(dani.getByRole("heading", { name: /Ana te invitó a/ })).toBeVisible();
  await dani.getByLabel("Tu nombre").fill("Dani");
  await dani.getByRole("button", { name: "Pedir sumarme" }).click();
  await expect(onScreen(dani, /^Pediste sumarte\./)).toBeVisible();
  await open(ana, `${fund}/movimientos`);
  await proposal(ana, "Dani pidió sumarse al fondo.").getByRole("button", { name: "Proponer sumarlo" }).click();
  await expect(onScreen(ana, "Ana propuso sumar a Dani al fondo. Lleva 1 de 2 votos.")).toBeVisible();
  await expect(onScreen(ana, "Dani pidió sumarse al fondo.")).toHaveCount(0);
  await open(dani, invite);
  await expect(onScreen(dani, "Ana propuso sumarte. Lleva 1 de 2 votos.")).toBeVisible();
  await open(beto, `${fund}/movimientos`);
  await proposal(beto, "sumar a Dani al fondo").getByRole("button", { name: "Votar" }).click();
  await expect(onScreen(beto, "Se sumó Dani al fondo.")).toBeVisible();
  await expect(onScreen(beto, "Ana propuso sumar a Dani al fondo. Se aprobó.")).toBeVisible();
  await open(dani, invite);
  await dani.getByRole("link", { name: "Ir al fondo" }).click();
  await expect(dani).toHaveURL(new RegExp(`${fund}$`));
  await expect(onScreen(dani, /^Esta semana te falta pagar \$\s10\.000\./)).toBeVisible();

  // 14. A week later (the fork's clock moves on), the heartbeat closes the fund's week 0: the agent leaves its summary
  // in Movimientos, and its panel shows it as it goes to the group, with WhatsApp's link carrying that same text
  // (spec, 9.4). Everything above happened in week 0; from here on, the clock doesn't come back.
  await advanceClock(604_800);
  await expect(async () => {
    const beat = await ana.request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${HEARTBEAT_SECRET}` } });
    expect(beat.status()).toBe(200); // 202 while a run after a vote still holds the agent
  }).toPass({ timeout: 60_000 });
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, "Cerré la semana 1. Te dejo el resumen para el grupo.")).toBeVisible();
  await ana.getByRole("link", { name: "Ver el resumen" }).click();
  const summary = ana.getByRole("dialog", { name: "Resumen de la semana" });
  const written = (await summary.locator("p", { hasText: "TesorerIA ·" }).textContent()) ?? "";
  expect(written).toMatch(/^TesorerIA · Fútbol de los jueves\nResumen de la semana 1 \(del \d{1,2}\/\d{1,2} al \d{1,2}\/\d{1,2}\)\n/);
  expect(written).toMatch(/\nEn el fondo hay \$\s[\d.]+(,\d{2})?\.\n/);
  // Ana, Beto and Caro paid week 1 (the contract's week 0): Ana and Caro $ 10.000 each after the fee, Beto 10 USDT.
  // Caro was given $ 1.000 of hers back (step 9), so she didn't pay that much of week 1's fee. Dani joined in it and
  // didn't pay any of it.
  expect(written).toMatch(/\nPagaron la cuota 2 de 4\. Les faltó pagar:\n· Caro, \$\s1\.000\n· Dani, \$\s10\.000\n/);
  expect(written).toMatch(/\n· Se aprobó devolverle \$\s1\.000 de su aporte a Caro\.\n/);
  expect(written).toContain("\n· Se sumó Dani al fondo.\n");
  expect(written).toMatch(/\n· Aportaron \$\s[\d.]+(,\d{2})? entre todos\.\n/);
  expect(written).toMatch(/\n· Le devolví \$\s5\.000 a Ana por la cancha\.\n/);
  expect(written).toMatch(/\n· Se aprobó pagarle \$\s3\.000 a Caro por la pelota nueva\.\n/);
  expect(written).toMatch(/\n· Se aprobó pagarle \$\s12\.000 a Caro por el asado\.\n/);
  expect(written).toMatch(/\n· Se aprobó pagarle \$\s12\.000 a Caro por las camisetas\.\n/);
  expect(written).not.toMatch(/Pelotas nuevas/); // Beto's proposal from the chat was never carried out
  expect(written).toMatch(new RegExp(`\\nPara aportar: http://localhost:3000${fund}$`, "i"));
  const send = await summary.getByRole("link", { name: "Mandar por WhatsApp" }).getAttribute("href");
  expect(new URL(send!).searchParams.get("text")).toBe(written);
  // "Copiar" puts that same text on the clipboard, and says so. (Windows' clipboard keeps line breaks as CRLF.)
  await ana.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await summary.getByRole("button", { name: "Copiar" }).click();
  await expect(summary.getByRole("button", { name: "Copiado" })).toBeVisible();
  expect((await ana.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")).toBe(written);

  // 15. With week 0 closed, the heartbeat also sent TesorerIA the fee the fund set aside from each contribution. It goes
  // once a week, from the contract's week 1 on. Checked once: the fork's jump in time breaks the block a second the
  // agent finds a week's start by (weekStartBlock).
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /Pasé \$\s[\d.,]+ de la comisión/)).toBeVisible();

  // 16. Dani puts in 2 USDT. Under the 5 USDT the agent converts at least, they stay hers, pending, through a run of the
  // agent. Then she leaves by a vote the web doesn't offer, each member from their own account: Ana proposes taking her
  // out (which is Ana's vote too), Beto votes, and Caro executes it. Dani takes her part: her pending USDT, all of it,
  // since she put in no pesos.
  const daniAccount = await accountOf(dani);
  await give(daniAccount, { usdt: 2_000_000n });
  await open(dani, `${fund}?p=aportar`);
  await dani.getByLabel("Cuánto aportás").fill("2");
  await dani.getByRole("button", { name: /Aportar 2\sUSDT/ }).click();
  await expect(dani).toHaveURL(/\?aporte=/);
  await expect(async () => {
    const beat = await ana.request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${HEARTBEAT_SECRET}` } });
    expect(beat.status()).toBe(200); // 202 while the run after her contribution holds the agent
  }).toPass({ timeout: 60_000 });
  expect(await fundV2(fundAddress).read.pendingDollar([daniAccount])).toBe(2_000_000n);
  expect(await usdtOf(daniAccount)).toBe(0n);
  const removal = await fundV2(fundAddress).read.proposalCount();
  const removeDani = encodeFunctionData({ abi: fundV2Abi, functionName: "propose", args: [REMOVE_MEMBER, daniAccount, zeroAddress, 0n, ""] });
  await asAccount(anaAccount, fundAddress, removeDani);
  await asAccount(betoAccount, fundAddress, encodeFunctionData({ abi: fundV2Abi, functionName: "vote", args: [removal] }));
  await asAccount(caroAccount, fundAddress, encodeFunctionData({ abi: fundV2Abi, functionName: "execute", args: [removal] }));
  expect(await usdtOf(daniAccount)).toBe(2_000_000n);
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /Dani dejó el fondo y se llevó su parte\./)).toBeVisible();
});
