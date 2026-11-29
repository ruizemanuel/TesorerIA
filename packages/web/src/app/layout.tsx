import type { Metadata, Viewport } from "next";
import { Encode_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { COUNTRIES } from "../lib/countries";
import { env } from "../lib/env";
import { LocaleProvider } from "../lib/i18n/client";
import { sideOf } from "../lib/i18n/locales";
import { getLocale, getMessages, getPageCountry } from "../lib/i18n/server";
import { siteMetadata } from "../lib/site-metadata";
import "./globals.css";

// One variable family: width 75–125 %, weight 100–900. `axes` only works without `weight`.
const encodeSans = Encode_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-encode-sans" });

export async function generateMetadata(): Promise<Metadata> {
  return siteMetadata(await getMessages(), env().ORIGIN);
}

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

/**
 * Every page, for the country of its IP when it's offered, in the language its request picks for that country (spec,
 * 6): a fund's pages speak the fund's instead (f/[address]/layout.tsx). Reading the cookie renders each page per
 * request, as they already were.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const country = await getPageCountry();
  const locale = await getLocale(country);
  return (
    <html lang={COUNTRIES[country].htmlLang[sideOf(locale)]} className={encodeSans.variable}>
      <body className="min-h-dvh font-sans antialiased">
        <LocaleProvider locale={locale} country={country}>
          {children}
        </LocaleProvider>
      </body>
    </html>
  );
}
