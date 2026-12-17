export type PanelState =
  | { kind: "aportar" }
  | { kind: "gasto" }
  | { kind: "cuenta" }
  | { kind: "pesos" }
  | { kind: "agente" }
  | { kind: "comprobante"; id: string }
  /** `week` is the contract's, from 0; the URL says it as people count it, from 1. */
  | { kind: "resumen"; week: number };

export function readPanel(search: { get(name: string): string | null }): PanelState | null {
  switch (search.get("p")) {
    case "aportar":
      return { kind: "aportar" };
    case "gasto":
      return { kind: "gasto" };
    case "cuenta":
      return { kind: "cuenta" };
    case "pesos":
      return { kind: "pesos" };
    case "agente":
      return { kind: "agente" };
    case "comprobante": {
      const id = search.get("id");
      return id ? { kind: "comprobante", id } : null;
    }
    case "resumen": {
      const week = search.get("semana");
      return week !== null && /^[1-9]\d{0,4}$/.test(week) ? { kind: "resumen", week: Number(week) - 1 } : null;
    }
    default:
      return null;
  }
}

export function panelKey(state: PanelState): string {
  if (state.kind === "comprobante") return `comprobante:${state.id}`;
  if (state.kind === "resumen") return `resumen:${state.week}`;
  return state.kind;
}

export function namesPanel(search: { get(name: string): string | null }, key: string): boolean {
  const state = readPanel(search);
  return state !== null && panelKey(state) === key;
}

export function hrefPanel(href: string, current: string): string | null {
  const state = readPanel(new URL(href, current).searchParams);
  return state === null ? null : panelKey(state);
}

export const REOPEN_PANEL = "tesoreria:reopen-panel";

export function samePage(href: string, pathname: string): boolean {
  // A stand-in origin: a link that resolves to any other one leaves the site.
  const origin = "http://page";
  const url = new URL(href, `${origin}${pathname}`);
  return url.origin === origin && url.pathname === pathname;
}

type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean };

/** A click with a modifier key or another button opens a tab or a window, and that's the browser's. */
export function isPlainClick(event: Click): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.defaultPrevented;
}
