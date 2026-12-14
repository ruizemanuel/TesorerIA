import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CreateFundForm } from "../src/components/create-fund-form";
import type { CountryCode } from "../src/lib/countries";
import { LocaleProvider } from "../src/lib/i18n/client";
import type { Locale } from "../src/lib/i18n/locales";

// The form goes to the draft through the app router, which isn't mounted when a test renders on its own.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/crear",
  useSearchParams: () => new URLSearchParams(),
}));

/** /crear's form as the page renders it: inside a LocaleProvider with the country chosen. */
function render(country: CountryCode, offered: readonly CountryCode[], locale: Locale = "es") {
  return renderToStaticMarkup(
    createElement(LocaleProvider, { locale, country, children: createElement(CreateFundForm, { loggedIn: true, country, offered }) }),
  );
}

describe("CreateFundForm (spec, 9)", () => {
  it("doesn't ask where the group is from with one country offered", () => {
    const html = render("AR", ["AR"]);
    expect(html).not.toContain("¿De dónde es el grupo?");
    expect(html).not.toContain("/crear?country=");
    // Argentina's defaults, as the form always started.
    expect(html).toContain('value="10.000"');
    expect(html).toContain('value="60.000"');
  });

  it("links each offered country, the chosen one marked, with that country's defaults", () => {
    const html = render("MX", ["AR", "MX"]);
    expect(html).toContain("¿De dónde es el grupo?");
    expect(html).toMatch(/<a href="\/crear\?country=AR"[^>]*>Argentina<\/a>/);
    expect(html).toMatch(/<a href="\/crear\?country=MX" aria-current="page"[^>]*>México<\/a>/);
    expect(html).not.toMatch(/country=AR" aria-current/);
    expect(html).toContain('value="100"');
    expect(html).toContain('value="600"');
    expect(render("AR", ["AR", "MX"], "en")).toContain("Where is the group from?");
  });

  it("proposes Brazil's defaults on a Brazilian page, and lists Brasil with the others when it's offered", () => {
    const html = render("BR", ["AR", "MX", "BR"], "pt");
    // Brazil's, written its way: R$ 30 a week and a R$ 180 cap, with no Spanish around it.
    expect(html).toContain('value="30"');
    expect(html).toContain('value="180"');
    expect(html).toContain("De onde é o grupo?");
    expect(html).not.toMatch(/¿|\bdel grupo\b|pesos/);
    expect(html).toMatch(/<a href="\/crear\?country=AR"[^>]*>Argentina<\/a>/);
    expect(html).toMatch(/<a href="\/crear\?country=MX"[^>]*>México<\/a>/);
    expect(html).toMatch(/<a href="\/crear\?country=BR" aria-current="page"[^>]*>Brasil<\/a>/);
    expect(html).not.toMatch(/country=(AR|MX)" aria-current/);
    // A page of Brazil in English keeps the same defaults, and names the country in English.
    const en = render("BR", ["AR", "MX", "BR"], "en");
    expect(en).toContain("Where is the group from?");
    expect(en).toMatch(/<a href="\/crear\?country=BR" aria-current="page"[^>]*>Brazil<\/a>/);
    expect(en).toContain('value="30"');
    expect(en).toContain('value="180"');
    // Without Brazil offered the picker doesn't list it, though a page of Brazil still renders its own defaults.
    expect(render("AR", ["AR", "MX"], "es")).not.toContain("country=BR");
    expect(render("BR", ["BR"], "pt")).not.toContain("De onde é o grupo?");
  });

  it("proposes Colombia's defaults on a Colombian page, and lists Colombia last with the others when it's offered", () => {
    const html = render("CO", ["AR", "MX", "BR", "CO"], "es");
    // Colombia's, written its way: $ 20.000 a week and a $ 120.000 cap, in neutral Spanish with no voseo around it.
    expect(html).toContain('value="20.000"');
    expect(html).toContain('value="120.000"');
    expect(html).toContain("¿De dónde es el grupo?");
    expect(html).not.toMatch(/Escribilo|Poné|tenés|\bde onde\b/);
    expect(html).toMatch(/<a href="\/crear\?country=AR"[^>]*>Argentina<\/a>/);
    expect(html).toMatch(/<a href="\/crear\?country=MX"[^>]*>México<\/a>/);
    expect(html).toMatch(/<a href="\/crear\?country=BR"[^>]*>Brasil<\/a>/);
    expect(html).toMatch(/<a href="\/crear\?country=CO" aria-current="page"[^>]*>Colombia<\/a>/);
    expect(html).not.toMatch(/country=(AR|MX|BR)" aria-current/);
    // The four in the order of the table, Colombia at the end.
    expect([...html.matchAll(/href="\/crear\?country=(\w\w)"/g)].map((link) => link[1])).toEqual(["AR", "MX", "BR", "CO"]);
    // A page of Colombia in English keeps the same defaults, and names the country in English.
    const en = render("CO", ["AR", "MX", "BR", "CO"], "en");
    expect(en).toContain("Where is the group from?");
    expect(en).toMatch(/<a href="\/crear\?country=CO" aria-current="page"[^>]*>Colombia<\/a>/);
    expect(en).toContain('value="20,000"');
    expect(en).toContain('value="120,000"');
    // Without Colombia offered the picker doesn't list it, though a page of Colombia still renders its own defaults.
    expect(render("AR", ["AR", "MX", "BR"], "es")).not.toContain("country=CO");
    expect(render("CO", ["CO"], "es")).not.toContain("¿De dónde es el grupo?");
  });
});
