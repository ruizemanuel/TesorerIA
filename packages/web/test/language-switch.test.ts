import { type ReactElement, createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LanguageSwitch } from "../src/components/language-switch";
import type { CountryCode } from "../src/lib/countries";
import { LocaleProvider } from "../src/lib/i18n/client";
import type { Locale } from "../src/lib/i18n/locales";

const router = vi.hoisted(() => ({ refreshes: 0 }));
// The switch asks Next's router for the page again; here that's only counted.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      router.refreshes++;
    },
  }),
}));

type ButtonProps = { "aria-label": string; "aria-pressed": boolean; onClick: () => void; children: string };

/** The buttons of a rendered tree, in order. */
function buttonsIn(node: unknown): Array<ReactElement<ButtonProps>> {
  if (Array.isArray(node)) return node.flatMap(buttonsIn);
  if (!isValidElement<{ children?: unknown }>(node)) return [];
  return node.type === "button" ? [node as ReactElement<ButtonProps>] : buttonsIn(node.props.children);
}

/**
 * The switch as a page of `country` in `locale` shows it: its markup, and its buttons, whose clicks run as they would in
 * the browser. The tests run without a DOM, so the switch is called inside a component that keeps what it returned.
 */
function render(locale: Locale, country: CountryCode) {
  let tree: ReactElement | undefined;
  function Kept() {
    tree = LanguageSwitch({});
    return tree;
  }
  const markup = renderToStaticMarkup(createElement(LocaleProvider, { locale, country, children: createElement(Kept) }));
  const buttons = buttonsIn(tree);
  return { markup, buttons, shown: buttons.map(({ props }) => [props.children, props["aria-label"], props["aria-pressed"]]) };
}

let page: { cookie: string };
beforeEach(() => {
  router.refreshes = 0;
  page = { cookie: "" };
  vi.stubGlobal("document", page);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LanguageSwitch: the page's two languages (spec, 6)", () => {
  it("offers Portuguese and English on a page of Brazil, and writes the language it picks", () => {
    const { markup, buttons, shown } = render("pt", "BR");
    expect(shown).toEqual([
      ["PT", "Português", true],
      ["EN", "English", false],
    ]);
    expect(markup).toContain('aria-label="Idioma"');
    buttons[1]!.props.onClick();
    expect(page.cookie).toMatch(/^lang=en; path=\/;/);
    expect(router.refreshes).toBe(1);
  });

  it("writes lang=pt when Portuguese is picked on a page of Brazil in English, and nothing for the language it's in", () => {
    const { buttons, shown } = render("en", "BR");
    expect(shown).toEqual([
      ["PT", "Português", false],
      ["EN", "English", true],
    ]);
    buttons[1]!.props.onClick();
    expect([page.cookie, router.refreshes]).toEqual(["", 0]);
    buttons[0]!.props.onClick();
    expect(page.cookie).toMatch(/^lang=pt; path=\/;/);
    expect(router.refreshes).toBe(1);
  });

  it("keeps Spanish and English on a page of Argentina or Mexico", () => {
    for (const country of ["AR", "MX"] as const) {
      expect(render("es", country).shown, country).toEqual([
        ["ES", "Español", true],
        ["EN", "English", false],
      ]);
    }
  });
});
