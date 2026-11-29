import type { Metadata } from "next";
import { sideOf } from "./i18n/locales";
import type { Messages } from "./i18n/messages";

const NAME = "TesorerIA";

const IMAGE_SIZE = { width: 1200, height: 630 };

/** The link preview of the pages in neutral Spanish (public/og/neutral.png): app/opengraph-image.png says it in Rioplatense. */
const NEUTRAL_IMAGE = { url: "/og/neutral.png", ...IMAGE_SIZE };

/** The link preview of the pages in Portuguese (public/og/portuguese.png), the neutral one's with the phrase in Portuguese. */
const PORTUGUESE_IMAGE = { url: "/og/portuguese.png", ...IMAGE_SIZE };

/**
 * A copy of app/opengraph-image.png, byte for byte, for a fund's page whose own preview is the image of today on a site
 * whose own preview differs (fundPageMetadata). A page's own Open Graph can't point at the original: its URL carries a
 * hash that Next writes at build time.
 */
const RIOPLATENSE_IMAGE = { url: "/og/rioplatense.png", ...IMAGE_SIZE };

type OpenGraph = NonNullable<Metadata["openGraph"]>;

/**
 * The link preview's image of `m`'s page when it has one of its own, or null for the image of today
 * (app/opengraph-image.png): neutral Spanish and Portuguese say the phrase in their own words. English, in any country,
 * is the one of today, and so is Rioplatense Spanish.
 */
function imageOf(m: Messages) {
  if (m.locale === "en") return null;
  switch (m.country.dictionary) {
    case "neutral":
      return NEUTRAL_IMAGE;
    case "portuguese":
      return PORTUGUESE_IMAGE;
    case "rioplatense":
      return null;
  }
}

/** The `og:locale` of `m`'s page: its country's, in the language the page speaks. */
const ogLocaleOf = (m: Messages) => m.country.ogLocale[sideOf(m.locale)];

/**
 * A page's Open Graph (spec, 9.6): its country's locale, and in neutral Spanish and Portuguese its own image. Every other
 * page leaves `images` out altogether, not empty: Next puts app/opengraph-image.png in only while the key is missing.
 */
function openGraphOf(m: Messages): OpenGraph {
  const openGraph: OpenGraph = { type: "website", siteName: NAME, locale: ogLocaleOf(m) };
  const image = imageOf(m);
  return image === null ? openGraph : { ...openGraph, images: [{ ...image, alt: m.meta.imageAlt }] };
}

/**
 * Every page's title, description and link preview (spec, 9.6), in the request's language and for its country. The image
 * is app/opengraph-image.png, or public/og/neutral.png in neutral Spanish and public/og/portuguese.png in Portuguese;
 * `origin` makes its URL absolute, which WhatsApp needs. X reads it from og:image. A page with a title of its own gets
 * the name after it. Open Graph and X get no title or description here: Next copies in the page's, the name included, as
 * long as the page sets neither openGraph nor twitter, which would replace these whole and drop the image with them
 * (only a fund's page whose preview differs from the site's does, see fundPageMetadata).
 */
export function siteMetadata(m: Messages, origin: string): Metadata {
  return {
    metadataBase: new URL(origin),
    title: { default: NAME, template: `%s · ${NAME}` },
    description: m.meta.description,
    openGraph: openGraphOf(m),
    twitter: { card: "summary_large_image" },
  };
}

/**
 * The title and description of a fund's page for its link preview, in the fund's country (spec, 6). `m` is the fund's;
 * `site` is what the site's own metadata says on that screen, the visitor's page (getMessages without a country). The
 * site's Open Graph is the visitor's, so a fund's preview that differs from it sets the whole of its own, which replaces
 * the site's, and X, which sets nothing here, copies its image from it:
 * - a fund with an image of its own (neutral Spanish, Portuguese) always gets its own Open Graph, with that image;
 * - any other fund, on a site whose own preview differs from the fund's (the site has an image of its own, or its locale
 *   isn't the fund's), gets its own too, with the copy of today's image, so a member in Mexico or Brazil who shares an
 *   Argentine fund's link doesn't send their country's preview;
 * - every other fund leaves it to the site's, as before. In English the site's is the same for every country (en_US and
 *   the image of today), and a Rioplatense fund on a Rioplatense page is the site's own.
 *
 * In Argentina and Mexico the fund's language and the site's are always the same one (a page picks it from the same
 * cookie and browser, between Spanish and English), so the rule gives what it always did.
 */
export function fundPageMetadata(m: Messages, page: { title: string; description: string }, site: Messages): Metadata {
  if (imageOf(m) !== null) return { ...page, openGraph: openGraphOf(m) };
  if (imageOf(site) !== null || ogLocaleOf(site) !== ogLocaleOf(m)) {
    return { ...page, openGraph: { ...openGraphOf(m), images: [{ ...RIOPLATENSE_IMAGE, alt: m.meta.imageAlt }] } };
  }
  return page;
}
