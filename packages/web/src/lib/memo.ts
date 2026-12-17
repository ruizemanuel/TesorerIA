type Entry<T> = { at: number; promise: Promise<T | null> };

const MAX_KEYS = 32;

// One map per memo name, per process: route handlers and pages may load this module more than once in development.
const shared = globalThis as { tesoreriaMemos?: Map<string, Map<string, Entry<unknown>>> };

export function ttlMemo<T>(
  name: string,
  ttlMs: number,
  load: (key: string) => Promise<T | null>,
  now: () => number = Date.now,
): (key: string) => Promise<T | null> {
  const memos = (shared.tesoreriaMemos ??= new Map());
  if (!memos.has(name)) memos.set(name, new Map());
  const entries = memos.get(name) as Map<string, Entry<T>>;

  return (key) => {
    const at = now();
    const kept = entries.get(key);
    if (kept !== undefined && at - kept.at < ttlMs) return kept.promise;

    entries.delete(key); // Set again below, so the map's order is the order of the reads.
    if (entries.size >= MAX_KEYS) entries.delete(entries.keys().next().value!);
    const entry: Entry<T> = { at, promise: load(key) };
    entries.set(key, entry);
    const forget = () => {
      if (entries.get(key) === entry) entries.delete(key);
    };
    entry.promise.then((value) => {
      if (value === null) forget();
    }, forget);
    return entry.promise;
  };
}
