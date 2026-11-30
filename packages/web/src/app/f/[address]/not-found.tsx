"use client";

import { NotFoundView } from "../../../components/not-found-view";
import { useMessages } from "../../../lib/i18n/client";

/**
 * A fund's pages' `notFound()`, including a fund the person isn't part of: in the country the fund's layout speaks (spec,
 * 6), the fund's, or the visitor's where no fund is. A not-found gets no params, so it reads the layout's LocaleProvider,
 * in the browser's components.
 */
export default function FundNotFound() {
  return <NotFoundView m={useMessages().notFound} />;
}
