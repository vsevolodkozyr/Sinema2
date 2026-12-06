"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

type Choices = Record<number, number | null>;
const empty = () => "";
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};

function decode(text: string): Choices {
  try {
    const entries: unknown = JSON.parse(text);
    if (!Array.isArray(entries)) return {};
    return Object.fromEntries(entries.filter(pair => Array.isArray(pair) &&
      Number.isInteger(pair[0]) && pair[0] > 0 && pair[0] <= 0xffffffff &&
      (pair[1] === null || (Number.isInteger(pair[1]) && pair[1] > 0 && pair[1] <= 0xffffffff))));
  } catch { return {}; }
}

// Only physical seat and category IDs survive a tab refresh. Prices, personal
// details and paid tickets always come from the current session/server response.
export function useSeatDraft(showtimeId: number) {
  const key = "sinema.seats." + showtimeId;
  const [edited, setEdited] = useState<Choices | null>(null);
  const stored = useSyncExternalStore(subscribe, () => {
    try { return window.sessionStorage.getItem(key) ?? ""; } catch { return ""; }
  }, empty);
  const chosen = useMemo(() => edited ?? decode(stored), [edited, stored]);
  function save(next: Choices) {
    setEdited(next);
    const entries = Object.entries(next).map(([id, category]) => [Number(id), category]);
    try {
      if (entries.length) window.sessionStorage.setItem(key, JSON.stringify(entries));
      else window.sessionStorage.removeItem(key);
    } catch { /* The in-memory draft still works when storage is disabled. */ }
  }
  function choose(id: number, category: number | null) { save({ ...chosen, [id]: category }); }
  function remove(id: number) { const next = { ...chosen }; delete next[id]; save(next); }
  return { chosen, choose, remove, clear: () => save({}), restored: edited === null && Object.keys(chosen).length > 0 };
}

