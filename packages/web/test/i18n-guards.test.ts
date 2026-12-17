import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COUNTRIES, type Country, wordsOf } from "../src/lib/countries";
import type { Dictionary } from "../src/lib/i18n/es";
import { en } from "../src/lib/i18n/en";
import { enReais } from "../src/lib/i18n/en-reais";
import { es } from "../src/lib/i18n/es";
import { neutral } from "../src/lib/i18n/neutral";
import { pt } from "../src/lib/i18n/pt";

const SRC = join(import.meta.dirname, "../src");
const SPANISH = /[áéíóúñÁÉÍÓÚÑ¿¡]/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

function spoken(said: unknown): string[] {
  if (Array.isArray(said)) return said.flatMap(spoken);
  return isValidElement(said) ? [renderToStaticMarkup(said)] : [String(said)];
}

function sentencesAt(dictionary: unknown, argsFor: (path: string) => unknown[] = () => STAND_INS, path = ""): Array<[path: string, sentence: string]> {
  if (typeof dictionary === "string") return [[path, dictionary]];
  if (typeof dictionary === "function") return spoken((dictionary as (...args: unknown[]) => unknown)(...argsFor(path))).map((s) => [path, s]);
  if (Array.isArray(dictionary)) return dictionary.flatMap((inner) => sentencesAt(inner, argsFor, path));
  if (typeof dictionary === "object" && dictionary !== null) {
    return Object.entries(dictionary).flatMap(([key, inner]) => sentencesAt(inner, argsFor, path === "" ? key : `${path}.${key}`));
  }
  return [];
}
/** Not "Y": Spanish's "and" would read as Spanish in the Portuguese. */
const STAND_INS = ["X", "Z", 2, 3];

const sentences = (dictionary: unknown): string[] => sentencesAt(dictionary).map(([, sentence]) => sentence);

const JARGON = /\b(gas|hash(es)?|wallets?|blockchains?|tokens?|smart accounts?)\b/i;
const jargonIn = (said: string[]) => said.filter((sentence) => JARGON.test(sentence));

describe("no Spanish outside the dictionaries", () => {
  const ALLOWED = new Set([
    "lib/chat/scripted-model.ts", // The e2e's stand-in model, which runs in Spanish.
    "lib/countries.ts", // Each country's words in its own language: data of the table, not UI text.
    "lib/chat/instructions.ts", // The Spanish and Portuguese variants of the chat model's instructions: a prompt, not UI.
  ]);

  it("finds no accented Spanish in the code", () => {
    const leaks = files(SRC)
      .filter((path) => !relative(SRC, path).replaceAll("\\", "/").startsWith("lib/i18n/"))
      .filter((path) => !ALLOWED.has(relative(SRC, path).replaceAll("\\", "/")))
      .flatMap((path) =>
        withoutComments(readFileSync(path, "utf8"))
          .split("\n")
          .flatMap((line, i) => (SPANISH.test(line) ? [`${relative(SRC, path)}:${i + 1}: ${line.trim()}`] : [])),
      );
    expect(leaks).toEqual([]);
  });

  it("finds no Spanish in the English dictionary, but for the Ripio app's own buttons", () => {
    const RIPIO_BUTTONS = /Depositar/g;
    const leaks = sentences(en).filter((sentence) => SPANISH.test(sentence.replace(RIPIO_BUTTONS, "")));
    expect(leaks).toEqual([]);
  });
});

describe("no jargon in any language", () => {
  it("never says gas, hash, wallet, blockchain, token or smart account", () => {
    for (const dictionary of [es, en]) expect(jargonIn(sentences(dictionary))).toEqual([]);
  });

  it("keeps jargon out of the neutral dictionary", () => {
    expect(jargonIn(sentences(neutral))).toEqual([]);
  });
});

describe("the neutral Spanish", () => {
  /** "acá" is left out on purpose: the neutral says "aquí". */
  const ALLOWED = new Set([
    "ahí",
    "cambié",
    "cargué",
    "cerré",
    "demás",
    "deposité",
    "después",
    "devolví",
    "está",
    "estás",
    "esté",
    "guardé",
    "más",
    "país",
    "pasé",
    "qué",
    "revisé",
    "sí",
    "aquí",
    "convertí",
    "envié",
    "podrás",
  ]);
  const VOSEO_CLITICS = new Set([
    "cargalos",
    "contame",
    "copiala",
    "escribila",
    "escribilo",
    "escribinos",
    "pedile",
    "pegala",
    "preguntale",
    "preguntame",
    "sumate",
    "vendelos",
    "vos",
    "sos",
  ]);
  const RIOPLATENSE = new Set(["plata", "acá", "che", "laburo", "guita", "boludo", "colectivo", "ojo", "mail", "reintegro", "reintegros", "andando"]);

  const words = (said: string[]) => said.flatMap((sentence) => sentence.toLowerCase().match(/\p{L}+/gu) ?? []);
  const voseoIn = (said: string[]) => [
    ...new Set(words(said).filter((word) => (/[áéí]s?$/.test(word) && !ALLOWED.has(word)) || VOSEO_CLITICS.has(word))),
  ];

  it("finds the voseo where there is some: in the Rioplatense dictionary", () => {
    expect(voseoIn(sentences(es))).toEqual(expect.arrayContaining(["confirmá", "tenés", "sumate", "vos"]));
  });

  it("has no voseo in the neutral dictionary", () => {
    expect(voseoIn(sentences(neutral))).toEqual([]);
  });

  it("says dinero, not plata, and none of the Rioplatense words", () => {
    expect([...new Set(words(sentences(neutral)).filter((word) => RIOPLATENSE.has(word)))]).toEqual([]);
    expect(neutral.home.title).toBe("El dinero del grupo, sin tesorero.");
  });

  it("names Ripio's buttons as the ramp and its app show them", () => {
    expect(neutral.cashOut.sellWithRipio).toBe("Vender con Ripio");
    expect(neutral.cashOut.sellIntro("CLABE")).toContain("Vender con Ripio");
    expect(neutral.cashOut.depositInstructions("wMXN")).toContain("Depositar");
  });
});

describe("the Portuguese", () => {
  /** "semana", "confirma" and "toca" are left out: Portuguese writes them the same. */
  const SPANISH_ONLY = new Set([
    "el",
    "los",
    "las",
    "del",
    "con",
    "en",
    "un",
    "y",
    "sin",
    "hasta",
    "ya",
    "su",
    "sus",
    "tú",
    "tu",
    "vos",
    "usted",
    "dinero",
    "plata",
    "pesos",
    "fondo",
    "una",
    "pero",
    "cuando",
    "hay",
    "muy",
    "también",
    "aquí",
    "ahora",
    "puedes",
    "tienes",
    "quieres",
    "miembro",
    "cuota",
    "gasto",
    "dirección",
    "cuenta",
  ]);
  /** A pronoun after a hyphen stays with its verb: "vê-los" and "pagá-las" are no Spanish "los" or "las". */
  const words = (said: string[]) => said.flatMap((sentence) => sentence.toLowerCase().match(/[\p{L}-]+/gu) ?? []);
  const spanishIn = (said: string[]) => [...new Set(words(said).filter((word) => SPANISH_ONLY.has(word)))];

  /** The branch a page of Brazil shows: no dollar, no Ripio app, one left, no name and no note. */
  const OTHER_BRANCH: Record<string, unknown[]> = {
    "home.steps": [false],
    "cashOut.passed": ["X", false],
    "chat.remaining": [1],
    "expense.proposalsLeft": [1],
    "timeline.convertedLess": ["X", "Z", 2, null],
    "timeline.convertedMore": ["X", "Z", 2, null],
    "timeline.proposal.pay": ["X", "Z", ""],
    "timeline.proposal.giveBack": ["X", "Z", ""],
    "timeline.expense.what": ["X", "Z", ""],
  };
  const bothBranches = (dictionary: Dictionary): string[] => [
    ...sentences(dictionary),
    ...sentencesAt(dictionary, (path) => OTHER_BRANCH[path] ?? STAND_INS).map(([, sentence]) => sentence),
  ];

  it("finds those words where there are some: in the neutral Spanish", () => {
    expect(spanishIn(sentences(neutral))).toEqual(expect.arrayContaining(["el", "con", "fondo", "dinero"]));
  });

  it("has no Spanish in the Portuguese dictionary", () => {
    expect(spanishIn(bothBranches(pt))).toEqual([]);
    expect(bothBranches(pt).filter((sentence) => /[¿¡ñÑ]/.test(sentence))).toEqual([]);
  });

  it("never brings back the calques a native speaker's review took out: aportar, Sacar para reais, devolver a despesa", () => {
    // Money goes in with "Contribuir", out with "Sacar via Pix", and an expense is reimbursed ("reembolsar"), never given back.
    const OLD_NAMES = /aport|Sacar para reais|devolver (a|esta|uma) despesa/i;
    expect(bothBranches(pt).filter((sentence) => OLD_NAMES.test(sentence))).toEqual([]);
  });

  it("keeps jargon out of the Portuguese and of Brazil's English", () => {
    expect(jargonIn(bothBranches(pt))).toEqual([]);
    expect(jargonIn(bothBranches(enReais))).toEqual([]);
  });

  it("never says pesos in Brazil's English", () => {
    expect(bothBranches(enReais).filter((sentence) => /\bpesos?\b/i.test(sentence))).toEqual([]);
  });

  it("names Ripio's off-ramp button as ours, beside the ramp's own Portuguese", () => {
    expect(pt.cashOut.sellWithRipio).toBe("Vender com Ripio");
    expect(pt.cashOut.sellIntro("chave Pix")).toBe(
      "Toque em Vender com Ripio: você informa sua chave Pix e a Ripio gera um endereço na rede Celo. Cole esse endereço aqui e envie: o dinheiro cai na sua conta do banco.",
    );
    expect(pt.cashOut.sellIntroSaved).toContain("Vender com Ripio");
    expect(pt.cashOut.depositInstructions("wBRL")).toContain("Depositar");
  });
});

/** A page shows them only where the country has Ripio's app (`ripioApp`) or the fund has a dollar: a Mexican or a Brazilian fund never does. */
const ONLY_WITH_THE_APP_OR_A_DOLLAR = new Set([
  "contribute.ripioWithdraw",
  "cashOut.depositInstructions",
]);

function inPageOf(country: Country, dictionary: Dictionary): Array<[path: string, sentence: string]> {
  const words = wordsOf({ locale: dictionary.locale, country });
  const args: Record<string, unknown[]> = {
    "cashOut.sellIntro": [words.bankAccount],
    "cashOut.depositInstructions": [words.token],
    "cashOut.passed": ["X", country.ripioApp],
    "contribute.ripioWithdraw": [words.token],
    "contribute.rampOnly": [words.token],
    "chat.brief.now": ["X", "3", words.timeName],
    "home.steps": [country.currency.dollar !== null],
  };
  return sentencesAt(dictionary, (path) => args[path] ?? STAND_INS);
}

describe("no Argentina in a page of Mexico", () => {
  const MEXICO = COUNTRIES.MX;
  /** With more than one country offered, any page lists Argentina's name. */
  const NAMES_THE_COUNTRIES = new Set(["create.countryName.AR"]);
  const ARGENTINA = /wARS|\bARS\b|CBU|CVU|\balias\b|Argentin|app de Ripio|Ripio app|\bla app\b|\bthe app\b/i;

  const inMexico = (dictionary: Dictionary) =>
    inPageOf(MEXICO, dictionary).filter(([path]) => !ONLY_WITH_THE_APP_OR_A_DOLLAR.has(path) && !NAMES_THE_COUNTRIES.has(path));

  it("names neither wARS, the CBU, Argentina nor Ripio's app, in neutral Spanish or in English", () => {
    for (const dictionary of [neutral, en]) {
      expect(inMexico(dictionary).filter(([, sentence]) => ARGENTINA.test(sentence))).toEqual([]);
    }
  });

  it("would find them in an Argentine page", () => {
    const words = COUNTRIES.AR.words.own;
    expect(ARGENTINA.test(es.cashOut.sellIntro(words.bankAccount))).toBe(true);
    expect(ARGENTINA.test(es.chat.brief.now("X", "3", words.timeName))).toBe(true);
  });
});

describe("no Argentina or Mexico in a page of Brazil", () => {
  const BRAZIL = COUNTRIES.BR;
  const ELSEWHERE =
    /wARS|\bARS\b|CBU|CVU|\balias\b|Argentin|wMXN|\bMXN\b|CLABE|Ciudad de México|Mexico City|app de Ripio|app da Ripio|aplicativo da Ripio|Ripio app|\bthe app\b|\bpesos?\b/i;

  /** The names of the countries are left out: any page lists them all. */
  const inBrazil = (dictionary: Dictionary) =>
    inPageOf(BRAZIL, dictionary).filter(([path]) => !ONLY_WITH_THE_APP_OR_A_DOLLAR.has(path) && !path.startsWith("create.countryName."));

  it("names none of them, in Portuguese or in Brazil's English", () => {
    for (const dictionary of [pt, enReais]) expect(inBrazil(dictionary).filter(([, sentence]) => ELSEWHERE.test(sentence))).toEqual([]);
  });

  it("would find them in a page of Argentina or Mexico", () => {
    expect(ELSEWHERE.test(neutral.cashOut.sellIntro(COUNTRIES.MX.words.own.bankAccount))).toBe(true);
    expect(ELSEWHERE.test(en.chat.brief.now("X", "3", COUNTRIES.MX.words.en.timeName))).toBe(true);
    expect(ELSEWHERE.test(en.fund.cashOut)).toBe(true);
  });
});

describe("no other country in a page of Colombia, and no Colombia in a page of Mexico", () => {
  const ELSEWHERE =
    /wARS|\bARS\b|CBU|CVU|\balias\b|Argentin|wMXN|\bMXN\b|CLABE|Ciudad de México|Mexico City|wBRL|\bBRL\b|\bPix\b|Brasília|app de Ripio|Ripio app|\bla app\b|\bthe app\b/i;
  const COLOMBIA = /Bre-B|wCOP|\bCOP\b|Colombia/i;

  /** The names of the countries are left out: any page lists them all. */
  const inPage = (country: Country) => (dictionary: Dictionary) =>
    inPageOf(country, dictionary).filter(([path]) => !ONLY_WITH_THE_APP_OR_A_DOLLAR.has(path) && !path.startsWith("create.countryName."));
  const inColombia = inPage(COUNTRIES.CO);
  const inMexico = inPage(COUNTRIES.MX);

  it("names none of them in Colombia, in neutral Spanish or in English", () => {
    for (const dictionary of [neutral, en]) expect(inColombia(dictionary).filter(([, sentence]) => ELSEWHERE.test(sentence))).toEqual([]);
  });

  it("names nothing of Colombia in Mexico, in neutral Spanish or in English", () => {
    for (const dictionary of [neutral, en]) expect(inMexico(dictionary).filter(([, sentence]) => COLOMBIA.test(sentence))).toEqual([]);
  });

  it("would find them where they are", () => {
    expect(COLOMBIA.test(neutral.cashOut.sellIntro(COUNTRIES.CO.words.own.bankAccount))).toBe(true);
    expect(ELSEWHERE.test(neutral.cashOut.sellIntro(COUNTRIES.MX.words.own.bankAccount))).toBe(true);
  });
});
