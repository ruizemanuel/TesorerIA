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

/** FundV2's Action.RemoveMember. */
const REMOVE_MEMBER = 2;

/**
 * What credits `net` wARS whole after the fund's 0,25 % fee, to the unit: what Aportar sends for a week, and shows
 * rounded up to the centavo.
 */
const withFee = (net: bigint) => (net * 10_000n + 9_975n - 1n) / 9_975n;

/** Printed to measure MAX_CREATE_FUND_GAS and MAX_OPERATION_GAS. */
async function printOperationGas(what: string, account: Address, fromBlock: bigint): Promise<void> {
  const gas = await operationsGas(account, fromBlock);
  expect(gas).toHaveLength(1);
  console.log(`Gas used by ${what}: ${gas[0]}`);
}

/**
 * The route answers 202 once it ran (or found the agent busy), and 429 when its once-a-minute limit refuses it: then
 * the page asks once more when the minute ends, and that run is waited for too, or it could take the agent from under
 * the next step. Call it before the operation.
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

  const anaAccount = await accountOf(ana);
  await give(anaAccount);
  await ana.reload({ waitUntil: "networkidle" });
  await ana.getByLabel(/Votos necesarios/).selectOption("2");
  const beforeCreating = await latestBlock();
  await ana.getByRole("button", { name: "Crear fondo" }).click();
  await expect(ana).toHaveURL(/\/f\/0x[0-9a-fA-F]{40}$/);
  await expect(onScreen(ana, /^falta pagar/)).toHaveCount(3); // The fund's inicio, with nobody paid yet.
  const fund = new URL(ana.url()).pathname;
  const fundAddress = getAddress(fund.slice("/f/".length));
  expect(await fundV2(fundAddress).read.feeBps()).toBe(25);
  expect(await fundV2(fundAddress).read.currency()).toBe(WARS);
  await printOperationGas("Ana's createFund on FundFactoryV2, with her Safe deployed in it", anaAccount, beforeCreating);

  await open(ana, `${fund}?p=cuenta`);
  const yourFunds = ana.getByRole("dialog", { name: "Tu cuenta" }).getByRole("region", { name: "Tus fondos" });
  await expect(yourFunds.getByText(/^Fútbol de los jueves · estás acá$/)).toBeVisible();
  await expect(yourFunds.getByRole("link", { name: "Crear otro fondo" })).toHaveAttribute("href", "/crear");
  const inviteSomeone = ana.getByRole("dialog", { name: "Tu cuenta" }).getByRole("region", { name: "Invitar a alguien" });
  await expect(inviteSomeone.getByText(invite, { exact: true })).toBeVisible();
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
  await ana.waitForLoadState("networkidle"); // A tap before React hydrates the page is lost.
  await ana.getByRole("button", { name: "Entrar con mi passkey" }).click();
  await expect(ana).toHaveURL(new RegExp(`${fund}$`));
  // The home page takes her back to the last fund she opened.
  await open(ana, "/");
  await expect(ana).toHaveURL(new RegExp(`${fund}$`));

  // Aportar offers what covers his week (a little over 6 USDT at the fork's price), and he puts in all 10: what goes
  // over is paid ahead.
  const betoAccount = await accountOf(beto);
  await give(betoAccount, { usdt: 10_000_000n });
  await open(beto, `${fund}?p=aportar`);
  await expect(onScreen(beto, /Cubre los \$\s10\.000, al precio de ahora\./)).toBeVisible();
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
  await expect(beto.getByRole("img", { name: "pagó" })).toHaveCount(1); // Beto's; Ana and Caro still owe.
  await expect(onScreen(beto, /Estás al día, con \$\s[\d.]+(,\d{1,2})? adelantados\./)).toBeVisible();
  await expect(async () => {
    await beto.goto(`${fund}/movimientos`);
    await expect(onScreen(beto, /Pasé a pesos los 10\sUSDT de Beto/)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 120_000 });
  // Ana's inicio, open all along and never reloaded, catches up by itself.
  await expect(ana.getByRole("img", { name: "pagó" })).toHaveCount(1);
  await expect(onScreen(ana, /Pasé a pesos los 10\sUSDT de Beto/)).toBeVisible();
  // With nothing new on the chain, it doesn't ask the server again: a look (one every 15 s) reads only the chain.
  expect(await serverRenders(ana, () => ana.waitForTimeout(20_000))).toEqual([]);

  // $ 10.025,07 credits her $ 10.000 whole after the fee, to the unit, and it's all she's given: her account is left
  // with nothing, so what she passes on to Ripio later is only what the agent pays her back.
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
  // The run after a contribution must end before Ana's expense, which then finds the agent free.
  const runAfterContribution = agentRunEnds(ana);
  const beforeAnasContribution = await latestBlock();
  await ana.getByRole("button", { name: /Aportar \$\s10\.025,07/ }).click();
  await expect(ana).toHaveURL(/\?aporte=/);
  await printOperationGas("Ana's contribute of $ 10.025,07", anaAccount, beforeAnasContribution);
  await expect(ana.getByRole("img", { name: "pagó" })).toHaveCount(2);
  expect([202, 429]).toContain(await runAfterContribution);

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
  await expect(onScreen(ana, /Le devolví \$\s5\.000 a Ana/)).toBeVisible(); // The inicio behind the panel, refreshed.
  await ana.goto(`${fund}/movimientos`);
  await expect(onScreen(ana, /Le devolví \$\s5\.000 a Ana por la cancha/)).toBeVisible();

  await open(caro, `${fund}?p=gasto`);
  await caro.getByLabel("Otro gasto (se vota)").check();
  await caro.getByLabel("Cuánto pagaste").fill("3.000");
  await caro.getByLabel("Nota (opcional)").fill("la pelota nueva");
  await caro.getByRole("button", { name: "Cargar el gasto" }).click();
  await expect(caro.getByText(/el agente lo propuso/)).toBeVisible();

  // Beto's vote completes the count and executes it in the same operation. Each vote fires a run of the agent that
  // nobody waits for: the expenses that follow must find the agent free.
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

  // Two $ 12.000 expenses, and the fund can pay one: the vote that completes the second can't pay it, so it goes alone
  // and the proposal waits for pesos. The agent's proposals of the week, shared among the members, leave Caro room for
  // these and her give-back.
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

  // The agent always puts a give-back to the vote, and once Ana's and Beto's votes approve it, Caro owes it again. The
  // runs after the votes must end before Beto's chat.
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
  await beto.unrouteAll({ behavior: "wait" }); // A render still held goes on, slowly.
  await beto.getByRole("button", { name: "Volver" }).click();
  await beto.getByRole("link", { name: "Movimientos", exact: true }).click();
  await expect(beto).toHaveURL(new RegExp(`${fund}/movimientos$`));
  await expect(onScreen(beto, /Pelotas nuevas/)).toBeVisible();
  // On a desktop's width the bottom bar hides, and the floating button takes Beto back to the agent.
  await beto.setViewportSize({ width: 1280, height: 800 });
  await beto.getByRole("link", { name: "Preguntale al agente" }).click();
  await expect(beto.getByRole("dialog", { name: "Agente" }).getByText(/el agente lo propuso y ahora lo vota el grupo/)).toBeVisible();
  // A reload with the panel open starts a new conversation: the panel the server sends must take over in the browser
  // without errors, and answer.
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

  const ripio = privateKeyToAddress(generatePrivateKey());
  await open(ana, fund);
  await ana.getByRole("link", { name: "Tu cuenta" }).click();
  const account = ana.getByRole("dialog", { name: "Tu cuenta" });
  await expect(account.getByText(/\$\s5\.000/)).toBeVisible();
  await account.getByRole("link", { name: "Pasar a pesos con Ripio" }).click();
  const pesos = ana.getByRole("dialog", { name: "Pasar a pesos" });
  await expect(pesos.getByRole("link", { name: "Vender con Ripio" })).toHaveAttribute(
    "href",
    "https://ramp.ripio.com/offramp?country=AR&chain=42220&token=WARS&amount=5000",
  );
  // Pasted with the spaces a copy brings.
  await pesos.getByLabel("Tu dirección de Ripio").fill(`  ${ripio} `);
  await pesos.getByLabel("Cuánto pasás").fill("2.000");
  await pesos.getByRole("button", { name: /Pasar \$\s2\.000 a Ripio/ }).click();
  await expect(pesos.getByText(/Pasaste \$\s2\.000 a Ripio/)).toBeVisible();
  expect(await warsOf(ripio)).toBe(2_000n * 10n ** 18n);
  // The race that could show the old balance needs a node that lags behind the pass's block, which a single anvil
  // node can't produce.
  await expect(pesos.getByRole("button", { name: /Pasar \$\s3\.000 a Ripio/ })).toBeVisible();
  await expect(pesos.getByText(ripio)).toBeVisible();
  await pesos.getByRole("button", { name: "Volver" }).click();
  await expect(onScreen(ana, /En tu cuenta tenés \$\s3\.000/)).toBeVisible();
  await open(ana, fund);
  await ana.getByRole("link", { name: "Pasar a pesos", exact: true }).click();
  await expect(pesos.getByText("A tu cuenta de Ripio")).toBeVisible();
  await expect(pesos.getByText(ripio)).toBeVisible();
  // With an address remembered, Ripio's own sale is still offered: the remembered one may be the app's.
  await expect(pesos.getByRole("link", { name: "Vender con Ripio" })).toHaveAttribute(
    "href",
    "https://ramp.ripio.com/offramp?country=AR&chain=42220&token=WARS&amount=3000",
  );
  await pesos.getByRole("button", { name: /Pasar \$\s3\.000 a Ripio/ }).click();
  await expect(pesos.getByText(/Pasaste \$\s3\.000 a Ripio/)).toBeVisible();
  expect(await warsOf(ripio)).toBe(5_000n * 10n ** 18n);
  expect(await warsOf(await accountOf(ana))).toBe(0n); // All of it, to the last unit.
  await expect(pesos.getByText("No tenés pesos en tu cuenta para pasar.")).toBeVisible();

  await open(ana, `${fund}?p=cuenta`);
  await account.getByRole("button", { name: "English" }).click();
  const yourAccount = ana.getByRole("dialog", { name: "Your account" });
  await expect(yourAccount).toBeVisible();
  await expect(ana.locator("html")).toHaveAttribute("lang", "en");
  await yourAccount.getByRole("button", { name: "Back" }).click(); // The panel's back arrow, read out in English now.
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

  // Ana's proposal is her vote too, and Beto's vote completes the count and adds Dani in the same operation. Dani owes
  // this week's dues: she joined in it.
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

  // A week later (the fork's clock moves on), the heartbeat closes the fund's week 0. Everything above happened in
  // week 0; from here on, the clock doesn't come back.
  await advanceClock(604_800);
  await expect(async () => {
    const beat = await ana.request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${HEARTBEAT_SECRET}` } });
    expect(beat.status()).toBe(200); // 202 while a run after a vote still holds the agent.
  }).toPass({ timeout: 60_000 });
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, "Cerré la semana 1. Te dejo el resumen para el grupo.")).toBeVisible();
  await ana.getByRole("link", { name: "Ver el resumen" }).click();
  const summary = ana.getByRole("dialog", { name: "Resumen de la semana" });
  const written = (await summary.locator("p", { hasText: "TesorerIA ·" }).textContent()) ?? "";
  expect(written).toMatch(/^TesorerIA · Fútbol de los jueves\nResumen de la semana 1 \(del \d{1,2}\/\d{1,2} al \d{1,2}\/\d{1,2}\)\n/);
  expect(written).toMatch(/\nEn el fondo hay \$\s[\d.]+(,\d{2})?\.\n/);
  // Ana, Beto and Caro paid week 1 (the contract's week 0): Ana and Caro $ 10.000 each after the fee, Beto 10 USDT.
  // Caro was given $ 1.000 of hers back, so she didn't pay that much of week 1's fee. Dani joined in it and didn't pay
  // any of it.
  expect(written).toMatch(/\nPagaron la cuota 2 de 4\. Les faltó pagar:\n· Caro, \$\s1\.000\n· Dani, \$\s10\.000\n/);
  expect(written).toMatch(/\n· Se aprobó devolverle \$\s1\.000 de su aporte a Caro\.\n/);
  expect(written).toContain("\n· Se sumó Dani al fondo.\n");
  expect(written).toMatch(/\n· Aportaron \$\s[\d.]+(,\d{2})? entre todos\.\n/);
  expect(written).toMatch(/\n· Le devolví \$\s5\.000 a Ana por la cancha\.\n/);
  expect(written).toMatch(/\n· Se aprobó pagarle \$\s3\.000 a Caro por la pelota nueva\.\n/);
  expect(written).toMatch(/\n· Se aprobó pagarle \$\s12\.000 a Caro por el asado\.\n/);
  expect(written).toMatch(/\n· Se aprobó pagarle \$\s12\.000 a Caro por las camisetas\.\n/);
  expect(written).not.toMatch(/Pelotas nuevas/); // Beto's proposal from the chat was never carried out.
  expect(written).toMatch(new RegExp(`\\nPara aportar: http://localhost:3000${fund}$`, "i"));
  const send = await summary.getByRole("link", { name: "Mandar por WhatsApp" }).getAttribute("href");
  expect(new URL(send!).searchParams.get("text")).toBe(written);
  // Windows' clipboard keeps line breaks as CRLF.
  await ana.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await summary.getByRole("button", { name: "Copiar" }).click();
  await expect(summary.getByRole("button", { name: "Copiado" })).toBeVisible();
  expect((await ana.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")).toBe(written);

  // The fee set aside goes to TesorerIA once a week, from the contract's week 1 on. Checked once: the fork's jump in
  // time breaks the block a second the agent finds a week's start by.
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /Pasé \$\s[\d.,]+ de la comisión/)).toBeVisible();

  // Under the 5 USDT the agent converts at least, Dani's 2 stay hers, pending, through a run of the agent. The web
  // doesn't offer a removal, so each member acts from their own account: a proposal is its proposer's vote too. Dani
  // takes her part: her pending USDT, all of it, since she put in no pesos.
  const daniAccount = await accountOf(dani);
  await give(daniAccount, { usdt: 2_000_000n });
  await open(dani, `${fund}?p=aportar`);
  await dani.getByLabel("Cuánto aportás").fill("2");
  await dani.getByRole("button", { name: /Aportar 2\sUSDT/ }).click();
  await expect(dani).toHaveURL(/\?aporte=/);
  await expect(async () => {
    const beat = await ana.request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${HEARTBEAT_SECRET}` } });
    expect(beat.status()).toBe(200); // 202 while the run after her contribution holds the agent.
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
