import { type Page, type Response, expect, test } from "@playwright/test";
import { getAddress, zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import {
  HEARTBEAT_SECRET,
  WBRL,
  accountOf,
  fundV2,
  give,
  latestBlock,
  onScreen,
  open,
  operationTimes,
  phone,
  setTokenBalance,
  tokenBalanceOf,
} from "./support";

/** One wBRL, in its 18-decimal units. */
const U = 10n ** 18n;

/**
 * What credits `net` wBRL whole after the fund's 0.25% fee, to the unit: what Contribuir sends for a week (contribute.ts'
 * withFee), and shows rounded up to the centavo. As mexico.spec's.
 */
const withFee = (net: bigint) => (net * 10_000n + 9_975n - 1n) / 9_975n;

const BRASILIA = "America/Sao_Paulo";

/**
 * What no Portuguese screen of Brazil says (spec, 14): Spanish's opening marks, Rioplatense's "plata", and Argentina's
 * and Mexico's pesos, bank accounts and token.
 */
const NOT_PORTUGUESE = ["¿", "¡", "plata", "pesos", "CBU", "CLABE", "wARS"];

/**
 * Checks that the screen `page` shows says none of NOT_PORTUGUESE, in any case: all of its text, the parts hidden at
 * this width too (the inicio's other timeline), but not its scripts, which Playwright's text leaves out. That text joins
 * an element's children with nothing in between ("ArgentinaMéxicoBrasil"), so each is looked for anywhere, not as a
 * whole word. Called once the screen's own text is there, so it never reads a page still loading.
 */
async function speaksOnlyPortuguese(page: Page): Promise<void> {
  for (const text of NOT_PORTUGUESE) await expect(page.locator("body")).not.toContainText(text, { ignoreCase: true });
}

/** Checks that an English screen of a Brazilian fund never says pesos, as speaksOnlyPortuguese: enReais says reais. */
async function saysNoPesos(page: Page): Promise<void> {
  await expect(page.locator("body")).not.toContainText("pesos", { ignoreCase: true });
}

/**
 * Waits for the run of the agent that `page` asks for after a member's operation to end, so that the next step finds
 * the agent free: as mexico.spec's. 202 once it ran (or found the agent busy), 429 when its once-a-minute limit refused
 * it, and then the page asks once more when the minute ends, and that run is waited for too.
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

/** Calls the heartbeat, as mexico.spec does, until it runs: it answers 202 while a run after an operation holds the agent. */
async function heartbeat(page: Page): Promise<void> {
  await expect(async () => {
    const beat = await page.request.post("/api/agent/heartbeat", { headers: { authorization: `Bearer ${HEARTBEAT_SECRET}` } });
    expect(beat.status()).toBe(200);
  }).toPass({ timeout: 60_000 });
}

/**
 * `date` on Brasília's clock: its day, as a number to count days by and as Portuguese and English write it, and its
 * time. Portuguese writes the day as Intl writes it for pt-BR, two digits each ("03/11"), and the hour in two digits
 * too ("09:05"); English, "Nov 3" and "9:05".
 */
function onBrasiliaClock(date: Date) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: BRASILIA, ...options }).formatToParts(date).map(({ type, value }) => [type, value]));
  const { year, month, day } = part({ year: "numeric", month: "numeric", day: "numeric" });
  const { hour, minute } = part({ hour: "numeric", minute: "2-digit", hourCycle: "h23" });
  const { month: monthName } = part({ month: "short" });
  const twoDigits = (text: string | undefined) => String(Number(text)).padStart(2, "0");
  return {
    dayNumber: Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000,
    day: { pt: `${twoDigits(day)}/${twoDigits(month)}`, en: `${monthName} ${Number(day)}` },
    time: { pt: `${twoDigits(hour)}:${minute}`, en: `${Number(hour)}:${minute}` },
  };
}

/**
 * When Movimentações says a movement made at `at` happened, on Brasília's clock: "Hoje, 09:05" ("Today, 9:05") on the
 * server's day, "Ontem, 23:58" on the one before, and only its day, "28/11" ("Nov 28"), when the fork's clock is past
 * the server's day, as after fund.spec, which moves the fork a week ahead. Any minute from 2 before `at` to 10 after
 * reads it, for the same reasons as mexico.spec's mexicoCityTime: the web puts a block's time at one block a second back
 * from the latest, which the fork's blocks don't keep to. Brasília keeps Buenos Aires's offset (UTC-3, with no summer
 * time since 2019), so this tells the fund's clock from UTC's or Mexico City's but not from Argentina's: the zone itself
 * is pinned by the unit tests (format.test.ts, timeline-list.test.ts).
 */
function brasiliaTime(at: Date, locale: "pt" | "en"): RegExp {
  const words = locale === "pt" ? { today: "Hoje", yesterday: "Ontem" } : { today: "Today", yesterday: "Yesterday" };
  const today = onBrasiliaClock(new Date()).dayNumber;
  const texts = Array.from({ length: 13 }, (_, i) => i - 2).map((minutes) => {
    const clock = onBrasiliaClock(new Date(at.getTime() + minutes * 60_000));
    const daysAgo = today - clock.dayNumber;
    if (daysAgo === 0) return `${words.today}, ${clock.time[locale]}`;
    if (daysAgo === 1) return `${words.yesterday}, ${clock.time[locale]}`;
    if (daysAgo < 0) return clock.day[locale];
    throw new Error(`A movement made during the test reads as ${daysAgo} days old`);
  });
  // No digit on either side: "8/11" isn't read inside "28/11", nor "Nov 2" inside "Nov 28".
  return new RegExp(`(?<!\\d)(?:${[...new Set(texts)].join("|")})(?!\\d)`);
}

test("a Brazilian group creates a wBRL fund in Portuguese, contributes through Ripio's ramp, gets the agreed expense back and cashes it out, on Brasília's clock", async ({
  browser,
}) => {
  // Playwright's browsers speak es-AR here (playwright.config.ts): the three friends' phones speak Brazilian Portuguese.
  const ana = await phone(await browser.newContext({ locale: "pt-BR" }));
  const beto = await phone(await browser.newContext({ locale: "pt-BR" }));
  const caro = await phone(await browser.newContext({ locale: "pt-BR" }));

  // 1. Ana opens /crear. With no IP to read the page is Argentina's, which speaks Spanish and English, so her Portuguese
  // browser reads it in English. She picks Brazil: the page comes back in Portuguese, with Brazil's defaults.
  await open(ana, "/crear");
  await expect(ana.locator("main[lang]")).toHaveAttribute("lang", "en");
  await expect(ana.getByText("Where is the group from?")).toBeVisible();
  for (const name of ["Argentina", "Mexico", "Brazil"]) await expect(ana.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(ana.getByRole("link", { name: "Argentina", exact: true })).toHaveAttribute("aria-current", "page");
  await ana.getByRole("link", { name: "Brazil", exact: true }).click();
  await expect(ana).toHaveURL(/\/crear\?country=BR$/);
  await ana.waitForLoadState("networkidle"); // see open()
  await expect(ana.locator("main[lang]")).toHaveAttribute("lang", "pt-BR");
  await expect(ana.getByText("De onde é o grupo?")).toBeVisible();
  await expect(ana.getByRole("link", { name: "Brasil", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(ana.getByRole("heading", { name: "Monte o fundo do grupo" })).toBeVisible();
  await expect(ana.getByLabel("Cota de cada um por semana")).toHaveValue("30");
  await expect(ana.getByLabel("Despesa combinada")).toHaveValue("a quadra");
  await expect(ana.getByLabel("Limite por semana para essa despesa")).toHaveValue("180");
  await speaksOnlyPortuguese(ana);

  // 2. Ana creates her passkey and the fund; Beto and Caro join by the link, which speaks Portuguese and reais. Ana
  // deploys it, 2 votes of 3: a FundV2 in wBRL, with no dollar, the 0.25% fee and Brazil's cap.
  await ana.getByLabel("Seu nome").fill("Ana");
  await ana.getByLabel("Nome do fundo").fill("Futebol de quinta");
  await ana.getByRole("button", { name: "Criar minha passkey e o fundo" }).click();
  await expect(ana).toHaveURL(/\/f\/borrador\//);
  await expect(ana.getByText("Compartilhe este link no grupo")).toBeVisible();
  await speaksOnlyPortuguese(ana);
  const invite = (await ana.getByText("/invitacion/").textContent())!.trim();
  for (const [page, name] of [
    [beto, "Beto"],
    [caro, "Caro"],
  ] as const) {
    await open(page, invite);
    await expect(page.getByRole("heading", { name: /Ana convidou você para Futebol de quinta/ })).toBeVisible();
    await expect(
      onScreen(page, /Cada um põe R\$\s30 por semana\. O agente devolve até R\$\s180 por semana em despesas com a quadra\./),
    ).toBeVisible();
    await speaksOnlyPortuguese(page);
    await page.getByLabel("Seu nome").fill(name);
    await page.getByRole("button", { name: "Participar" }).click();
    await expect(page).toHaveURL(/\/f\/borrador\//);
    await expect(page.getByText("Quando todos tiverem entrado, Ana cria o fundo e ele começa a funcionar.")).toBeVisible();
    await speaksOnlyPortuguese(page);
  }
  const anaAccount = await accountOf(ana);
  await give(anaAccount); // CELO for her Safe's gas: the fork has no paymaster
  await ana.reload({ waitUntil: "networkidle" });
  await expect(ana.getByLabel(/Votos necessários/)).toBeVisible();
  await speaksOnlyPortuguese(ana);
  await ana.getByLabel(/Votos necessários/).selectOption("2");
  await ana.getByRole("button", { name: "Criar fundo" }).click();
  await expect(ana).toHaveURL(/\/f\/0x[0-9a-fA-F]{40}$/);
  await expect(onScreen(ana, /^deve R\$\s30 no total$/)).toHaveCount(3); // the fund's inicio, with nobody paid yet
  // The fund's pages speak its country, not the visitor's: the fund's layout says so under the page's own html.
  await expect(ana.locator("body > div[lang]")).toHaveAttribute("lang", "pt-BR");
  await speaksOnlyPortuguese(ana);
  const fund = new URL(ana.url()).pathname;
  const fundAddress = getAddress(fund.slice("/f/".length));
  expect(await fundV2(fundAddress).read.currency()).toBe(WBRL);
  expect(await fundV2(fundAddress).read.dollar()).toBe(zeroAddress);
  expect(await fundV2(fundAddress).read.feeBps()).toBe(25);
  expect(await fundV2(fundAddress).read.balanceCap()).toBe(1_500n * U);
  // Its public page, which the group hasn't turned on, answers with the fund's 404, inside the fund's layout: in
  // Portuguese, where the site's 404 would read this Argentine page in English for her (f/[address]/not-found.tsx).
  await open(ana, `${fund}/publico`);
  await expect(ana.getByRole("heading", { name: "Não encontramos essa página" })).toBeVisible();
  await expect(ana.locator("body > div[lang]")).toHaveAttribute("lang", "pt-BR");
  await speaksOnlyPortuguese(ana);

  // 3. Ana gets her week's wBRL, what credits R$ 30 whole after the fee, written straight into the token's storage: no
  // pool on the fork holds wBRL to give from. Contribuir has no tabs, since the fund takes no USDT, only Ripio's ramp
  // (Brazil has no Ripio app), loading R$ 30,0752… up to the centavo; and her account's address, with the warning to
  // pick Celo. She contributes it all, to the unit.
  await setTokenBalance(WBRL, anaAccount, withFee(30n * U));
  expect(await tokenBalanceOf(WBRL, anaAccount)).toBe(withFee(30n * U));
  await open(ana, `${fund}?p=aportar`);
  const contributePanel = ana.getByRole("dialog", { name: "Contribuir" });
  await expect(
    contributePanel.getByText("Adicione reais por Pix com a Ripio (lá eles aparecem como wBRL): o valor chega direto na sua conta do fundo."),
  ).toBeVisible();
  await expect(contributePanel.getByRole("link", { name: "Adicionar reais com Ripio" })).toHaveAttribute(
    "href",
    `https://ramp.ripio.com/?country=BR&chain=42220&token=WBRL&amount=30.08&address=${anaAccount}`,
  );
  await expect(contributePanel.getByText("Escolha a rede CELO. Se escolher outra, o dinheiro se perde.")).toBeVisible();
  await expect(contributePanel.getByText(anaAccount, { exact: true })).toBeVisible();
  await expect(contributePanel.getByRole("tab")).toHaveCount(0);
  await expect(contributePanel.getByText("Tenho USDT")).toHaveCount(0);
  await expect(contributePanel.getByText(/app da Ripio/)).toHaveCount(0);
  const contribute = contributePanel.getByRole("button", { name: /Contribuir com R\$\s30,08/ });
  await expect(contribute).toBeVisible();
  await speaksOnlyPortuguese(ana);
  // The run after a contribution must end before Ana's expense, which then finds the agent free (agentRunEnds).
  const runAfterContribution = agentRunEnds(ana);
  const beforeContribution = await latestBlock();
  await contribute.click();
  await expect(ana).toHaveURL(/\?aporte=/);
  await expect(ana.getByRole("img", { name: "pagou" })).toHaveCount(1);
  expect([202, 429]).toContain(await runAfterContribution);
  expect(await tokenBalanceOf(WBRL, anaAccount)).toBe(0n);
  expect(await tokenBalanceOf(WBRL, fundAddress)).toBe(withFee(30n * U));
  // The header's balance, written on the server (see mexico.spec): what the fund can pay, net of the fee set aside.
  await open(ana, fund);
  await expect(onScreen(ana, /^Saldo do fundo$/).locator("xpath=following-sibling::p[1]")).toHaveText(/^R\$\s30$/);
  await speaksOnlyPortuguese(ana);

  // 4. Movimentações tells her contribution as Contribuir's button said it, at its time in Brasília.
  const operations = await operationTimes(anaAccount, beforeContribution);
  expect(operations).toHaveLength(1);
  const contributedAt = operations[0]!;
  await ana.goto(`${fund}/movimientos`);
  const contribution = ana.getByRole("listitem").filter({ hasText: /Ana contribuiu com R\$\s30,08\./ }).filter({ visible: true });
  // After fund.spec the fork is a week ahead of the server, so the web shows only the day (see brasiliaTime).
  await expect(contribution).toContainText(brasiliaTime(contributedAt, "pt"));
  await speaksOnlyPortuguese(ana);

  // 5. Ana enters the agreed expense, R$ 20: the agent pays it back from the fund. The heartbeat then runs over the
  // Brazilian fund too, and Movimentações tells the reimbursement in Portuguese.
  await open(ana, `${fund}?p=gasto`);
  const expense = ana.getByRole("dialog", { name: "Adicionar uma despesa" });
  await expense.getByLabel("Quanto você pagou").fill("20");
  await expense.getByRole("button", { name: "Adicionar a despesa" }).click();
  await expect(expense.getByText("Pronto: o agente devolveu o dinheiro para você.")).toBeVisible();
  await speaksOnlyPortuguese(ana);
  await heartbeat(ana);
  expect(await tokenBalanceOf(WBRL, anaAccount)).toBe(20n * U);
  await ana.goto(`${fund}/movimientos`);
  await expect(onScreen(ana, /Devolvi R\$\s20 para Ana pela despesa com a quadra\./)).toBeVisible();
  await speaksOnlyPortuguese(ana);

  // 6. Ana cashes those R$ 20 out with Sacar via Pix. The panel asks for the address Vender com Ripio gives for her
  // chave Pix, and has no Ripio app to deposit in, nor to sell in once passed. A fresh address stands in for Ripio's.
  const ripio = privateKeyToAddress(generatePrivateKey());
  await open(ana, fund);
  await ana.getByRole("link", { name: "Sacar via Pix", exact: true }).click();
  const reais = ana.getByRole("dialog", { name: "Sacar via Pix" });
  await expect(
    reais.getByText(
      "Toque em Vender com Ripio: você informa sua chave Pix e a Ripio gera um endereço na rede Celo. Cole esse endereço aqui e envie: o dinheiro cai na sua conta do banco.",
    ),
  ).toBeVisible();
  await expect(reais.getByRole("link", { name: "Vender com Ripio" })).toHaveAttribute(
    "href",
    "https://ramp.ripio.com/offramp?country=BR&chain=42220&token=WBRL&amount=20",
  );
  await expect(reais.getByText(/app da Ripio/)).toHaveCount(0);
  await speaksOnlyPortuguese(ana);
  await reais.getByLabel("Seu endereço da Ripio").fill(ripio);
  await reais.getByRole("button", { name: /Enviar R\$\s20 para a Ripio/ }).click();
  await expect(reais.getByRole("status").filter({ hasText: "Você enviou" })).toHaveText(
    /^Você enviou R\$\s20 para a Ripio\. Se o endereço for do Vender com Ripio, o dinheiro cai automaticamente na sua conta do banco e a Ripio avisa por e-mail\.$/,
  );
  expect(await tokenBalanceOf(WBRL, ripio)).toBe(20n * U);
  expect(await tokenBalanceOf(WBRL, anaAccount)).toBe(0n);
  await speaksOnlyPortuguese(ana);

  // 7. In English (EN, from Sua conta), Brazil's reais read "BRL 20", cashing out is to reais, and the times are still
  // Brasília's. No English screen of the fund says pesos.
  await open(ana, `${fund}?p=cuenta`);
  const account = ana.getByRole("dialog", { name: "Sua conta" });
  await expect(account.getByText("Você entrou como Ana.")).toBeVisible();
  await speaksOnlyPortuguese(ana);
  await account.getByRole("button", { name: "English" }).click();
  const yourAccount = ana.getByRole("dialog", { name: "Your account" });
  await expect(yourAccount.getByText("You're logged in as Ana.")).toBeVisible();
  await expect(ana.locator("body > div[lang]")).toHaveAttribute("lang", "en");
  await saysNoPesos(ana);
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /I paid Ana back BRL\s20 for “a quadra”\./)).toBeVisible();
  const contributionInEnglish = ana.getByRole("listitem").filter({ hasText: /Ana contributed BRL\s30\.08\./ }).filter({ visible: true });
  // As in step 4: after fund.spec only the date is checked, and the unit tests pin the hour.
  await expect(contributionInEnglish).toContainText(brasiliaTime(contributedAt, "en"));
  await saysNoPesos(ana);
  await open(ana, fund);
  await expect(onScreen(ana, /^In the fund$/).locator("xpath=following-sibling::p[1]")).toHaveText(/^BRL\s10$/);
  await saysNoPesos(ana);
  await open(ana, `${fund}?p=pesos`);
  const cashOut = ana.getByRole("dialog", { name: "Cash out to reais" });
  await expect(cashOut.getByText("You have no reais in your account to cash out.")).toBeVisible();
  await saysNoPesos(ana);
});
