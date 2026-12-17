import { NotFoundView } from "../components/not-found-view";
import { getMessages } from "../lib/i18n/server";

export default async function NotFound() {
  const m = await getMessages();
  return <NotFoundView m={m.notFound} />;
}
