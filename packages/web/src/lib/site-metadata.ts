import type { Metadata } from "next";
import { sideOf } from "./i18n/locales";
import type { Messages } from "./i18n/messages";

const NAME = "TesorerIA";

const IMAGE_SIZE = { width: 1200, height: 630 };

const NEUTRAL_IMAGE = { url: "/og/neutral.png", ...IMAGE_SIZE };

const PORTUGUESE_IMAGE = { url: "/og/portuguese.png", ...IMAGE_SIZE };

/**
 * A copy of app/opengraph-image.png, byte for byte: a page's own Open Graph can't point at the original, whose URL
 * carries a hash that Next writes at build time.
 */
const RIOPLATENSE_IMAGE = { url: "/og/rioplatense.png", ...IMAGE_SIZE };

type OpenGraph = NonNullable<Metadata["openGraph"]>;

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

const ogLocaleOf = (m: Messages) => m.country.ogLocale[sideOf(m.locale)];

/**
 * Without an image of its own, `images` is left out altogether, not empty: Next puts app/opengraph-image.png in only
 * while the key is missing.
 */
function openGraphOf(m: Messages): OpenGraph {
  const openGraph: OpenGraph = { type: "website", siteName: NAME, locale: ogLocaleOf(m) };
  const image = imageOf(m);
  return image === null ? openGraph : { ...openGraph, images: [{ ...image, alt: m.meta.imageAlt }] };
}

/**
 * `origin` makes the image's URL absolute, which WhatsApp needs; X reads it from og:image. Open Graph and X get no
 * title or description here: Next copies in the page's as long as the page sets neither openGraph nor twitter, which
 * would replace these whole and drop the image with them.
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
 * `m` is the fund's; `site`, the visitor's page. A fund whose preview differs from the site's sets the whole of its own
 * Open Graph, which replaces the site's and which X copies its image from, so a member in Mexico or Brazil who shares
 * an Argentine fund's link doesn't send their country's preview.
 */
export function fundPageMetadata(m: Messages, page: { title: string; description: string }, site: Messages): Metadata {
  if (imageOf(m) !== null) return { ...page, openGraph: openGraphOf(m) };
  if (imageOf(site) !== null || ogLocaleOf(site) !== ogLocaleOf(m)) {
    return { ...page, openGraph: { ...openGraphOf(m), images: [{ ...RIOPLATENSE_IMAGE, alt: m.meta.imageAlt }] } };
  }
  return page;
}
