"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { useMessages } from "../lib/i18n/client";
import { REOPEN_PANEL, namesPanel } from "../lib/panel";
import { useRefresh } from "./refresh-provider";
import { BackArrow } from "./ui";

/**
 * Closing goes to `closeHref` through the History API: the page under it is already there, and the server isn't asked
 * again.
 */
export function Panel({
  panel,
  title,
  icon,
  closeHref,
  children,
}: {
  panel: string;
  title: string;
  icon?: ReactNode;
  closeHref: string;
  children: ReactNode;
}) {
  const m = useMessages();
  const dialog = useRef<HTMLDialogElement>(null);
  const { afterRefresh } = useRefresh();
  // Closed, with the URL still naming the panel until a refresh on its way lands.
  const closing = useRef(false);

  /**
   * The URL follows the closing once no refresh is on its way. Meanwhile a tap on the panel's link opens it again as it
   * is, which calls the closing off. By then the panel may be gone too, with the page it was on.
   */
  function close() {
    closing.current = true;
    afterRefresh(() => {
      if (!closing.current || dialog.current === null || dialog.current.open) return;
      closing.current = false;
      window.history.replaceState(null, "", closeHref);
    });
  }

  // After every render: the router can apply a closing and a reopening of this panel together (back and a tap, while a
  // refresh is on its way), and this dialog stays mounted, closed. The URL is read, not the router's state: right after
  // a closing it no longer names the panel, while the router can still say it does.
  useEffect(() => {
    const element = dialog.current;
    if (element === null || element.open || closing.current) return;
    if (namesPanel(new URLSearchParams(window.location.search), panel)) element.showModal();
  });

  useEffect(() => {
    const reopen = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== panel) return;
      closing.current = false;
      if (dialog.current?.open === false) dialog.current.showModal();
    };
    window.addEventListener(REOPEN_PANEL, reopen);
    return () => window.removeEventListener(REOPEN_PANEL, reopen);
  }, [panel]);

  return (
    <dialog ref={dialog} className="panel" aria-labelledby="panel-title" onClose={close}>
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full text-primary"
            aria-label={m.panels.back}
            onClick={() => dialog.current?.close()}
          >
            <BackArrow />
          </button>
          {icon}
          <h2 id="panel-title" className="text-lg font-semibold [font-stretch:87%]">
            {title}
          </h2>
        </header>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </dialog>
  );
}
