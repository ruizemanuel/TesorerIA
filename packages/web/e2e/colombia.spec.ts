import { type Page, expect, test } from "@playwright/test";
import { getAddress, zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import {
  WCOP,
  accountOf,
  agentRunEnds,
  fundV2,
  give,
  heartbeat,
  latestBlock,
  onScreen,
  open,
  operationTimes,
  phone,
  setTokenBalance,
  tokenBalanceOf,
  withFee,
} from "./support";

/** One wCOP, in its 18-decimal units. */
const U = 10n ** 18n;

const BOGOTA = "America/Bogota";

/**
 * What no neutral Spanish screen of Colombia says: Rioplatense's voseo, and the bank accounts, payment keys and tokens of
 * Argentina, Mexico and Brazil.
 */
const NOT_COLOMBIAN = ["tenés", "podés", "querés", "CBU", "CVU", "CLABE", "Pix", "wARS", "wMXN"];

/**
 * Checks that the screen `page` shows says none of NOT_COLOMBIAN, in any case: all of its text, the parts hidden at this
 * width too (the inicio's other timeline), but not its scripts, which Playwright's text leaves out. That text joins an
 * element's children with nothing in between ("ArgentinaMéxicoBrasilColombia"), so each is looked for anywhere, not as
 * a whole word. Called once the screen's own text is there, so it never reads a page still loading.
 */
async function speaksNeutralSpanish(page: Page): Promise<void> {
  for (const text of NOT_COLOMBIAN) await expect(page.locator("body")).not.toContainText(text, { ignoreCase: true });
}

/** What no English screen of a Colombian fund says: Mexico's bank account (CLABE) and token, and Brazil's payment key (Pix). */
const NOT_COLOMBIAN_IN_ENGLISH = ["CLABE", "Pix", "wMXN"];

/** Checks that the English screen `page` shows says none of NOT_COLOMBIAN_IN_ENGLISH, as speaksNeutralSpanish does. */
async function speaksEnglishOfColombia(page: Page): Promise<void> {
  for (const text of NOT_COLOMBIAN_IN_ENGLISH) await expect(page.locator("body")).not.toContainText(text, { ignoreCase: true });
}

/** `date` on Bogota's clock: its day, as a number to count days by and as Spanish and English write it, and its time. */
function onBogotaClock(date: Date) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: BOGOTA, ...options }).formatToParts(date).map(({ type, value }) => [type, value]));
  const { year, month, day } = part({ year: "numeric", month: "numeric", day: "numeric" });
  const { hour, minute } = part({ hour: "numeric", minute: "2-digit", hourCycle: "h23" });
  const { month: monthName } = part({ month: "short" });
  return {
    dayNumber: Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000,
    day: { es: `${Number(day)}/${Number(month)}`, en: `${monthName} ${Number(day)}` },
    time: `${Number(hour)}:${minute}`,
  };
}

/**
 * When Movimientos says a movement made at `at` happened, on Colombia's clock and never Buenos Aires's (two hours
 * later): "Hoy, 9:05" ("Today, 9:05") on the server's day, "Ayer, 23:58" on the one before, and only its day, "28/11"
 * ("Nov 28"), when the fork's clock is past the server's day. That last is a full run's: fund.spec moves the fork a
 * week ahead (its step 14), and the web counts days from the server's clock. The web puts a block's time at one block a
 * second back from the latest, which the fork's blocks don't keep to: a block for each transaction puts it a little
 * earlier, and an interval miner that lags puts it later, more the longer the wait since `at` (a minute and a half when
 * the agent's run waits out its once-a-minute limit). So any minute from 2 before `at` to 10 after reads it: still
 * hours away from Buenos Aires's. Colombia keeps UTC-5 all year, with no summer time, so this tells the fund's clock from
 * UTC's, Buenos Aires's, Brasília's and Mexico City's (UTC-6): the zone itself is pinned by the unit test "tells the time
 * and the fee as Colombia does" (format.test.ts).
 */
function colombiaTime(at: Date, locale: "es" | "en"): RegExp {
  const words = locale === "es" ? { today: "Hoy", yesterday: "Ayer" } : { today: "Today", yesterday: "Yesterday" };
  const today = onBogotaClock(new Date()).dayNumber;
  const texts = Array.from({ length: 13 }, (_, i) => i - 2).map((minutes) => {
    const clock = onBogotaClock(new Date(at.getTime() + minutes * 60_000));
    const daysAgo = today - clock.dayNumber;
    if (daysAgo === 0) return `${words.today}, ${clock.time}`;
    if (daysAgo === 1) return `${words.yesterday}, ${clock.time}`;
    if (daysAgo < 0) return clock.day[locale];
    throw new Error(`A movement made during the test reads as ${daysAgo} days old`);
  });
  // No digit on either side: "8/11" isn't read inside "28/11", nor "Nov 2" inside "Nov 28".
  return new RegExp(`(?<!\\d)(?:${[...new Set(texts)].join("|")})(?!\\d)`);
}

test("a Colombian group creates a wCOP fund, contributes through Ripio's ramp, gets the agreed expense back, and passes it on to Ripio, in neutral Spanish and on Colombia's clock", async ({
  browser,
}) => {
  // Playwright's browsers speak es-AR here (playwright.config.ts): the three friends' phones speak Colombian Spanish.
  const ana = await phone(await browser.newContext({ locale: "es-CO" }));
  const beto = await phone(await browser.newContext({ locale: "es-CO" }));
  const camilo = await phone(await browser.newContext({ locale: "es-CO" }));

  // 1. Ana opens /crear, which asks where the group is from and starts in Argentina, with its defaults (with no IP to
  // read, the page's own country, whose Spanish her browser's reads in Rioplatense), and picks Colombia: the page comes
  // back in neutral Spanish, with Colombia's defaults.
  await open(ana, "/crear");
  await expect(ana.locator("main[lang]")).toHaveAttribute("lang", "es-AR");
  await expect(ana.getByText("¿De dónde es el grupo?")).toBeVisible();
  for (const name of ["Argentina", "México", "Brasil", "Colombia"]) await expect(ana.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(ana.getByRole("link", { name: "Argentina", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(ana.getByLabel("Cuota de cada uno por semana")).toHaveValue("10.000");
  await ana.getByRole("link", { name: "Colombia", exact: true }).click();
  await expect(ana).toHaveURL(/\/crear\?country=CO$/);
  await ana.waitForLoadState("networkidle"); // see open()
  await expect(ana.locator("main[lang]")).toHaveAttribute("lang", "es-CO");
  await expect(ana.getByRole("link", { name: "Colombia", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(ana.getByRole("heading", { name: "Arma el fondo del grupo" })).toBeVisible();
  await expect(ana.getByLabel("Cuota de cada uno por semana")).toHaveValue("20.000");
  await expect(ana.getByLabel("Tope por semana para ese gasto")).toHaveValue("120.000");
  await speaksNeutralSpanish(ana);

  // 2. Ana creates her passkey and the fund; Beto and Camilo join by the link, which speaks neutral Spanish and Colombia's
  // pesos. Ana deploys it, 2 votes of 3: a FundV2 in wCOP, with no dollar, the 0.25% fee and Colombia's cap.
  await ana.getByLabel("Tu nombre").fill("Ana");
  await ana.getByLabel("Nombre del fondo").fill("Fútbol de los jueves");
  await ana.getByRole("button", { name: "Crear mi passkey y el fondo" }).click();
  await expect(ana).toHaveURL(/\/f\/borrador\//);
  await expect(ana.getByText("Comparte este enlace en el grupo")).toBeVisible();
  await speaksNeutralSpanish(ana);
  const invite = (await ana.getByText("/invitacion/").textContent())!.trim();
  for (const [page, name] of [
    [beto, "Beto"],
    [camilo, "Camilo"],
  ] as const) {
    await open(page, invite);
    await expect(page.getByRole("heading", { name: /Ana te invitó a/ })).toBeVisible();
    await expect(
      onScreen(page, /Cada uno pone \$\s20\.000 por semana\. El agente devuelve hasta \$\s120\.000 por semana por la cancha\./),
    ).toBeVisible();
    await speaksNeutralSpanish(page);
    await page.getByLabel("Tu nombre").fill(name);
    await page.getByRole("button", { name: "Unirme" }).click();
    await expect(page).toHaveURL(/\/f\/borrador\//);
    await expect(page.getByText("Cuando estén todos, Ana crea el fondo y empieza a funcionar.")).toBeVisible();
    await speaksNeutralSpanish(page);
  }
  const anaAccount = await accountOf(ana);
  await give(anaAccount); // CELO for her Safe's gas: the fork has no paymaster
  await ana.reload({ waitUntil: "networkidle" });
  await expect(ana.getByLabel(/Votos necesarios/)).toBeVisible();
  await speaksNeutralSpanish(ana);
  await ana.getByLabel(/Votos necesarios/).selectOption("2");
  await ana.getByRole("button", { name: "Crear fondo" }).click();
  await expect(ana).toHaveURL(/\/f\/0x[0-9a-fA-F]{40}$/);
  await expect(onScreen(ana, /^debe en total \$\s20\.000$/)).toHaveCount(3); // the fund's inicio, with nobody paid yet
  // The fund's pages speak its country, not the visitor's: the fund's layout says so under the page's own html.
  await expect(ana.locator("body > div[lang]")).toHaveAttribute("lang", "es-CO");
  await speaksNeutralSpanish(ana);
  const fund = new URL(ana.url()).pathname;
  const fundAddress = getAddress(fund.slice("/f/".length));
  expect(await fundV2(fundAddress).read.currency()).toBe(WCOP);
  expect(await fundV2(fundAddress).read.dollar()).toBe(zeroAddress);
  expect(await fundV2(fundAddress).read.feeBps()).toBe(25);
  expect(await fundV2(fundAddress).read.balanceCap()).toBe(900_000n * U);

  // 3. Ana gets her week's wCOP, what credits $ 20.000 whole after the fee, written straight into the token's storage: no
  // pool on the fork holds wCOP to give from. Aportar has no tabs, since the fund takes no USDT, only Ripio's ramp
  // (the web doesn't offer Ripio's app in Colombia, `ripioApp: false`), loading $ 20.050,1253… up to the centavo, as
  // Argentina's $ 10.025,07; and her account's address, with the warning to pick Celo. She contributes it all, to the unit.
  await setTokenBalance(WCOP, anaAccount, withFee(20_000n * U));
  expect(await tokenBalanceOf(WCOP, anaAccount)).toBe(withFee(20_000n * U));
  await open(ana, `${fund}?p=aportar`);
  const aportar = ana.getByRole("dialog", { name: "Aportar" });
  await expect(aportar.getByText("Compra wCOP con Ripio y llegan directo a tu cuenta del fondo.")).toBeVisible();
  await expect(aportar.getByRole("link", { name: "Cargar pesos con Ripio" })).toHaveAttribute(
    "href",
    `https://ramp.ripio.com/?country=CO&chain=42220&token=WCOP&amount=20050.13&address=${anaAccount}`,
  );
  await expect(aportar.getByText("Elige la red CELO. Si eliges otra, el dinero se pierde.")).toBeVisible();
  await expect(aportar.getByText(anaAccount, { exact: true })).toBeVisible();
  await expect(aportar.getByRole("tab")).toHaveCount(0);
  await expect(aportar.getByText("Tengo USDT")).toHaveCount(0);
  await expect(aportar.getByText(/app de Ripio/)).toHaveCount(0);
  const contribute = aportar.getByRole("button", { name: /Aportar \$\s20\.050,13/ });
  await expect(contribute).toBeVisible();
  await speaksNeutralSpanish(ana);
  // The run after a contribution must end before Ana's expense, which then finds the agent free (agentRunEnds).
  const runAfterContribution = agentRunEnds(ana);
  const beforeContribution = await latestBlock();
  await contribute.click();
  await expect(ana).toHaveURL(/\?aporte=/);
  await expect(ana.getByRole("img", { name: "pagó" })).toHaveCount(1);
  expect([202, 429]).toContain(await runAfterContribution);
  expect(await tokenBalanceOf(WCOP, anaAccount)).toBe(0n);
  expect(await tokenBalanceOf(WCOP, fundAddress)).toBe(withFee(20_000n * U));
  // The inicio's own text speaks the fund's country too, not only its panels (the layout's provider): without
  // ?aporte=, whose count-up runs in the browser like them, the page itself writes the header's balance on the server.
  // It's what the fund can pay, net of the fee set aside (balanceInCurrency): $ 20.000, with a space after the sign.
  await open(ana, fund);
  await expect(onScreen(ana, /^En el fondo$/).locator("xpath=following-sibling::p[1]")).toHaveText(/^\$\s20\.000$/);
  await speaksNeutralSpanish(ana);

  // 4. Movimientos tells her contribution as Aportar's button said it, at its time in Colombia.
  const operations = await operationTimes(anaAccount, beforeContribution);
  expect(operations).toHaveLength(1);
  const contributedAt = operations[0]!;
  await ana.goto(`${fund}/movimientos`);
  const contribution = ana.getByRole("listitem").filter({ hasText: /Ana aportó \$\s20\.050,13\./ }).filter({ visible: true });
  // After fund.spec (the default order) the fork is a week ahead of the server, so the web shows only the day and
  // only Colombia's date is checked here (run alone, its hour too). The hour in the fund's zone is pinned by
  // test/format.test.ts ("tells the time and the fee as Colombia does").
  await expect(contribution).toContainText(colombiaTime(contributedAt, "es"));
  await speaksNeutralSpanish(ana);

  // 5. Ana enters the agreed expense, $ 20.000, written as Colombia writes it: the agent pays it back from the fund. The
  // heartbeat then runs over the Colombian fund too, and Movimientos tells the reimbursement in neutral Spanish.
  await open(ana, `${fund}?p=gasto`);
  const expense = ana.getByRole("dialog", { name: "Cargar un gasto" });
  await expense.getByLabel("Cuánto pagaste").fill("20.000");
  await expense.getByRole("button", { name: "Cargar el gasto" }).click();
  await expect(expense.getByText("Listo: el agente te devolvió el dinero.")).toBeVisible();
  await speaksNeutralSpanish(ana);
  await heartbeat(ana);
  expect(await tokenBalanceOf(WCOP, anaAccount)).toBe(20_000n * U);
  await ana.goto(`${fund}/movimientos`);
  await expect(onScreen(ana, /Le devolví \$\s20\.000 a Ana por la cancha\./)).toBeVisible();
  await speaksNeutralSpanish(ana);

  // 6. Ana passes those $ 20.000 on to Ripio. The panel asks for the address Vender con Ripio gives for her bank account
  // or Bre-B key, and the web doesn't offer Ripio's app in Colombia (`ripioApp: false`), so there is none to deposit in,
  // nor to sell in once passed. A fresh address stands in for Ripio's.
  const ripio = privateKeyToAddress(generatePrivateKey());
  await open(ana, fund);
  await ana.getByRole("link", { name: "Pasar a pesos", exact: true }).click();
  const pesos = ana.getByRole("dialog", { name: "Pasar a pesos" });
  await expect(
    pesos.getByText(
      "Con Vender con Ripio ingresas tu cuenta bancaria o llave Bre-B y Ripio te da una dirección en la red Celo. Pégala aquí y envía: los pesos llegan a tu banco.",
    ),
  ).toBeVisible();
  await expect(pesos.getByRole("link", { name: "Vender con Ripio" })).toHaveAttribute(
    "href",
    "https://ramp.ripio.com/offramp?country=CO&chain=42220&token=WCOP&amount=20000",
  );
  await expect(pesos.getByText(/app de Ripio/)).toHaveCount(0);
  await speaksNeutralSpanish(ana);
  await pesos.getByLabel("Tu dirección de Ripio").fill(ripio);
  await pesos.getByRole("button", { name: /Pasar \$\s20\.000 a Ripio/ }).click();
  await expect(pesos.getByRole("status").filter({ hasText: "Pasaste" })).toHaveText(
    /^Pasaste \$\s20\.000 a Ripio\. Si la dirección es de Vender con Ripio, los pesos llegan solos a tu banco y Ripio te avisa por correo\.$/,
  );
  expect(await tokenBalanceOf(WCOP, ripio)).toBe(20_000n * U);
  expect(await tokenBalanceOf(WCOP, anaAccount)).toBe(0n);
  await speaksNeutralSpanish(ana);

  // 7. In English (EN, from Tu cuenta), Colombia's pesos read "COP 20,000", and the times are still Colombia's. No English
  // screen of the fund says CLABE, Pix or wMXN.
  await open(ana, `${fund}?p=cuenta`);
  const account = ana.getByRole("dialog", { name: "Tu cuenta" });
  await expect(account.getByText("Entraste como Ana.")).toBeVisible();
  await speaksNeutralSpanish(ana);
  await account.getByRole("button", { name: "English" }).click();
  await expect(ana.getByRole("dialog", { name: "Your account" })).toBeVisible();
  await expect(ana.locator("body > div[lang]")).toHaveAttribute("lang", "en");
  await speaksEnglishOfColombia(ana);
  await open(ana, `${fund}/movimientos`);
  await expect(onScreen(ana, /I paid Ana back COP\s20,000 for “la cancha”\./)).toBeVisible();
  const contributionInEnglish = ana.getByRole("listitem").filter({ hasText: /Ana contributed COP\s20,050\.13\./ }).filter({ visible: true });
  // As in step 4: after fund.spec only the date is checked, and the unit test pins the hour.
  await expect(contributionInEnglish).toContainText(colombiaTime(contributedAt, "en"));
  await speaksEnglishOfColombia(ana);
});
