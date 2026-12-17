export const LOCALES = ["es", "pt", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export type OwnLanguage = Exclude<Locale, "en">;
export type Side = "own" | "en";
export const LOCALE_COOKIE = "lang";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language's name in itself, whichever language the page is in. */
export const LOCALE_NAMES: Record<Locale, string> = { es: "Español", pt: "Português", en: "English" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function sideOf(locale: Locale): Side {
  return locale === "en" ? "en" : "own";
}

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

export type LanguageAsk = { cookie?: string | null; acceptLanguage?: string | null };

/**
 * English for a browser that asks only for other languages, as it's the global one; `own` with no header, or one with
 * nothing it can read.
 */
export function pickLocale({ cookie, acceptLanguage }: LanguageAsk, own: OwnLanguage): Locale {
  const spoken = (language: string | null | undefined): language is OwnLanguage | "en" => language === own || language === "en";
  if (spoken(cookie)) return cookie;
  const languages = preferred(acceptLanguage ?? "");
  if (languages.length === 0) return own;
  return languages.find(spoken) ?? "en";
}
