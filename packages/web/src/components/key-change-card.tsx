"use client";

import { useEffect, useId, useRef, useState } from "react";
import { userMessage } from "../lib/client/errors";
import { type KeyChangeStep, changeKey, confirmOnLoad } from "../lib/client/key-change";
import { loadMe } from "../lib/client/wallet";
import { useApi, useMessages } from "../lib/i18n/client";
import type { Messages } from "../lib/i18n/messages";
import { useRefresh } from "./refresh-provider";
import { Button, Card, CardTitle } from "./ui";

export type KeyChangeAsk = { due: boolean; resume: boolean };

const LATER_KEY = "tesoreria.key-change-later";

/** Storage that fails (a private window, blocked site data) reads as no. */
function saidLater(): boolean {
  try {
    return sessionStorage.getItem(LATER_KEY) === "yes";
  } catch {
    return false;
  }
}

function sayLater(): void {
  try {
    sessionStorage.setItem(LATER_KEY, "yes");
  } catch {
    // Not remembering only means being asked again on the next page.
  }
}

type Outcome = "open" | "changed" | "waiting";

function statusText(m: Messages, step: KeyChangeStep | "starting" | null, outcome: Outcome): string {
  if (step === "starting") return m.keyChange.working;
  if (step !== null) return m.keyChange.step[step];
  if (outcome === "changed") return m.keyChange.done;
  return outcome === "waiting" ? m.keyChange.waiting : "";
}

/**
 * With `resume`, a passkey is pending, so it asks the chain once as it loads: a swap that landed after its page closed
 * is confirmed then, as if the person had tapped, and a failure says nothing.
 */
function useKeyChange(resume = false) {
  const m = useMessages();
  const api = useApi();
  const { refresh } = useRefresh();
  const [step, setStep] = useState<KeyChangeStep | "starting" | null>(null);
  const [outcome, setOutcome] = useState<Outcome>("open"); // Changed or waiting: the button is not offered again.
  const [error, setError] = useState("");
  const busy = useRef(false); // A second click lands before the button re-renders as disabled.
  const asked = useRef(false); // Once per page, even when React runs the effect twice.

  useEffect(() => {
    if (!resume || asked.current) return;
    asked.current = true;
    void confirmOnLoad(api, resume).then((changed) => {
      if (!changed) return;
      setOutcome("changed");
      refresh();
    });
  }, [api, resume, refresh]);

  async function change() {
    if (busy.current) return;
    busy.current = true;
    setError("");
    setStep("starting");
    try {
      const me = await loadMe(api);
      const result = await changeKey(api, me, setStep);
      setOutcome(result);
      if (result === "changed") refresh();
    } catch (caught) {
      setError(userMessage(caught, m));
    } finally {
      setStep(null);
      busy.current = false;
    }
  }

  return { change, working: step !== null, outcome, status: statusText(m, step, outcome), error };
}

/** Both lines are in the page from the start, empty, so that a screen reader announces what they come to say. */
function KeyChangeAction({ keyChange }: { keyChange: ReturnType<typeof useKeyChange> }) {
  const m = useMessages();
  const { change, working, outcome, status, error } = keyChange;
  return (
    <>
      {outcome !== "changed" && (
        <Button variant="secondary" disabled={working || outcome !== "open"} onClick={change}>
          {m.keyChange.button}
        </Button>
      )}
      <div>
        <p role="status" className="font-semibold">
          {status}
        </p>
        <p role="alert" className="text-sm text-owe">
          {error}
        </p>
      </div>
    </>
  );
}

/** Once the change is done it stays on screen as the confirmation, even though the refreshed page no longer asks. */
export function KeyChangeCard({ due, resume }: KeyChangeAsk) {
  const m = useMessages();
  const keyChange = useKeyChange(resume); // The inicio is where the page loads: Tu cuenta opens over it, and doesn't ask again.
  // The server can't know what this browser's session said, so the card is on the page until it's read.
  const [later, setLater] = useState(false);
  useEffect(() => {
    setLater(saidLater());
  }, []);
  const done = keyChange.outcome === "changed";
  if (!done && (!due || later)) return null;
  return (
    <Card className="grid gap-3">
      {!done && (
        <div className="grid gap-1.5">
          <CardTitle>{resume ? m.keyChange.resume : m.keyChange.title}</CardTitle>
          <p>{m.keyChange.lead}</p>
          <p className="text-sm text-muted">{m.keyChange.twice}</p>
        </div>
      )}
      <KeyChangeAction keyChange={keyChange} />
      {!done && (
        <Button
          variant="link"
          disabled={keyChange.working}
          onClick={() => {
            sayLater();
            setLater(true);
          }}
        >
          {m.keyChange.later}
        </Button>
      )}
    </Card>
  );
}

export function KeyChangeSection({ due, resume }: KeyChangeAsk) {
  const m = useMessages();
  const heading = useId();
  const keyChange = useKeyChange();
  const done = keyChange.outcome === "changed";
  if (!done && !due) return null;
  return (
    <section aria-labelledby={heading} className="grid gap-2">
      {!done && (
        <>
          <h3 id={heading} className="text-sm font-semibold text-muted">
            {resume ? m.keyChange.resume : m.keyChange.title}
          </h3>
          <p>{m.keyChange.lead}</p>
          <p className="text-sm text-muted">{m.keyChange.twice}</p>
        </>
      )}
      <KeyChangeAction keyChange={keyChange} />
    </section>
  );
}
