import { NotFoundView } from "../components/not-found-view";
import { getMessages } from "../lib/i18n/server";

/**
 * Every `notFound()` of the app ends here but a fund's pages' (f/[address]/not-found.tsx), and so does every URL the
 * app doesn't have: in the visitor's country, as the root layout speaks it.
 */
export default async function NotFound() {
  const m = await getMessages();
  return <NotFoundView m={m.notFound} />;
}
