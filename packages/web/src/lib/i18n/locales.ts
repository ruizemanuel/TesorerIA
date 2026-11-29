/**
 * The languages the web speaks (spec, 6): each country's own, Spanish (Rioplatense or neutral, by the country) or
 * Portuguese, and English. A page speaks two of them, its country's own and English (languagesOf, in countries.ts).
 */
export const LOCALES = ["es", "pt", "en"] as const;
export type Locale = (typeof LOCALES)[number];
/** A country's own language: any but English. */
export type OwnLanguage = Exclude<Locale, "en">;
/** Where a language reads its country's tables: on the side of the country's own language, or on English's. */
export type Side = "own" | "en";
/** The cookie that remembers the language someone picked with the switch. */
export const LOCALE_COOKIE = "lang";
/** A year, in seconds. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language's name in itself: what the switch reads out, whichever language the page is in. */
export const LOCALE_NAMES: Record<Locale, string> = { es: "Español", pt: "Português", en: "English" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The side of a country's tables `locale` reads: English its own, and any other the country's own language's. */
export function sideOf(locale: Locale): Side {
  return locale === "en" ? "en" : "own";
}

/** The languages in an Accept-Language header, best first: primary subtags, lowercased, without q=0 or "*". */
function preferred(acceptLanguage: string): string[] {
  return acceptLanguage
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.split(";").map((piece) => piece.trim());
      const q = params.find((param) => param.startsWith("q="));
      const quality = q === undefined ? 1 : Number(q.slice(2));
      return { language: tag.toLowerCase().split("-")[0] ?? "", quality: Number.isFinite(quality) ? quality : 0, index };
    })
    .filter(({ language, quality }) => language !== "" && language !== "*" && quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index)
    .map(({ language }) => language);
}

/** What a request says about its language: the switch's cookie, and the browser's Accept-Language header. */
export type LanguageAsk = { cookie?: string | null; acceptLanguage?: string | null };

/**
 * The language of a page whose country speaks `own` (spec, 6), between `own` and English: the cookie, if it names one
 * of the two; else the browser's first language that is one of them; English for a browser that asks only for others
 * (it's the global one); `own` with no header, or one with nothing it can read. A cookie the page doesn't speak, like
 * `pt` on a page of Argentina, counts as none.
 */
export function pickLocale({ cookie, acceptLanguage }: LanguageAsk, own: OwnLanguage): Locale {
  const spoken = (language: string | null | undefined): language is OwnLanguage | "en" => language === own || language === "en";
  if (spoken(cookie)) return cookie;
  const languages = preferred(acceptLanguage ?? "");
  if (languages.length === 0) return own;
  return languages.find(spoken) ?? "en";
}
