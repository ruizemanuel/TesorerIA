"use client";

import { NotFoundView } from "../../../components/not-found-view";
import { useMessages } from "../../../lib/i18n/client";

/** A not-found gets no params, so it reads the layout's LocaleProvider, in the browser's components. */
export default function FundNotFound() {
  return <NotFoundView m={useMessages().notFound} />;
}
