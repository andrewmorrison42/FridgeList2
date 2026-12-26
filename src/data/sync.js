// The sync engine: local-first writes, deferred upload, delta polling,
// compaction. ARCHITECTURE.md §7.
//
// Every user action is applied locally and persisted before any network call.
// The UI reads local state. Upload happens afterwards and may fail without the
// user losing anything (FR-SYNC-6). A dead spot by the freezers costs
// propagation delay, never data.

import { currentShop } from '../core/shop.js';
import { isEvent } from '../core/events.js';
import { NOT_MODIFIED } from './storage.js';

const BACKOFF_MS = [2000, 4000, 8000, 16000, 30000];

/** Which file an event belongs in: shop-scoped, or the long-lived state log. */
export function pathFor(event, deviceId) {
  const shopId = event.payload?.shopId;
  const shopScoped = shopId && ['line.done', 'line.added', 'line.suppressed',
    'carryover.dismissed', 'shop.locked', 'shop.closed'].includes(event.type);
  return shopScoped
    ? `shops/${shopId}/log/${deviceId}.jsonl`
    : `state/log/${deviceId}.jsonl`;
}

/** Every event that can be read from a log, and how many lines could not be. */
function parseLog(text) {
  const events = [];
  let bad = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let e = null;
    try { e = JSON.parse(line); } catch { /* counted below */ }
    if (isEvent(e)) events.push(e); else bad += 1;
  }
  return { events, bad };
}

// `persist` saves events on this device (IndexedDB). It is called with every
// event that arrives — this device's own and those read from the folder —
// whether or not it changed the answer: an own event left unsaved would be
// lost at the next reload, and its id handed out again to a different event,
// which every other phone would then ignore.
export function createSync({ storage, store, deviceId, now = () => Date.now(), persist = () => {} }) {
  const etags = new Map();          // path -> last etag seen
  // Files known to have changed and not yet read. The folder reports a change
  // once, so one that could not be fetched has to be remembered here: it would
  // otherwise be missing until the phone that wrote it wrote it again.
  const toRead = new Set();
  let cursor = undefined;
  // Events emitted here, not yet confirmed up. It starts with every event this
  // device has ever made, not empty: the queue lives in memory, so anything
  // not uploaded before the app last closed — a failed write, a change made
  // before connecting — would otherwise stay on this phone for good. Writing
  // a device's own files again is harmless (push rewrites each whole), so the
  // first tick of every session makes sure the folder has all of them.
  let unsent = store.events.filter((e) => e.dev === deviceId);
  const queuedAt = new WeakMap();   // event → when it was made, for those made since opening
  const openedAt = now();
  let failures = 0;
  let lastPullAt = null;            // when this device last had everything
  let lastPushAt = null;
  let pullError = null;
  let pushError = null;
  let stopped = false;

  /** Record a locally created event: local state first, upload afterwards. */
  function record(events) {
    const list = [].concat(events);
    persist(list);
    store.apply(list);              // FR-SYNC-7 — the screen updates now
    unsent.push(...list);
    for (const e of list) queuedAt.set(e, now());
    return list;
  }

  /** Everything this device has that belongs in `path`. */
  function ownEventsFor(path) {
    return store.events.filter((e) => e.dev === deviceId && pathFor(e, deviceId) === path);
  }

  /**
   * Write this device's own files. Never anyone else's — that rule is what
   * removes the lost-update window entirely (§4).
   */
  async function push() {
    const paths = new Set(unsent.map((e) => pathFor(e, deviceId)));
    if (paths.size === 0) return { pushed: 0 };
    let pushed = 0;
    let failed = null;
    for (const path of paths) {
      if (stopped) break;
      const events = ownEventsFor(path);
      try {
        await storage.write(path, events.map((e) => JSON.stringify(e)).join('\n'));
        // Only events actually written are cleared from the queue: not one
        // made while this upload was on its way, which is not in it. A failed
        // write leaves them queued, and the file's previous version intact.
        const written = new Set(events);
        unsent = unsent.filter((e) => !written.has(e));
        pushed += events.length;
        failures = 0;
      } catch (err) {
        failures += 1;
        failed = err.message;
      }
    }
    pushError = failed;
    lastPushAt = now();
    return { pushed };
  }

  /** Fetch what changed elsewhere and merge it. */
  async function pull() {
    try {
      const d = await storage.delta(cursor);
      cursor = d.cursor;
      for (const path of d.changes) toRead.add(path);
    } catch (err) {
      failures += 1;
      pullError = err.message;
      return { applied: 0, ok: false };
    }

    let applied = 0;
    let failed = null;
    for (const path of [...toRead]) {
      toRead.delete(path);
      // Only the phones' logs. The folder is shared with the earlier app and
      // holds its files too (recipes-data.json, shopping-list.json, backups),
      // and a snapshot duplicates a log that is rewritten alongside it.
      if (!/(^|\/)log\/[^/]+\.jsonl$/.test(path)) continue;
      if (path.endsWith(`${deviceId}.jsonl`)) continue;      // our own writing
      if (path.includes('/presence/')) continue;             // handled by presence.js
      try {
        const got = await storage.read(path, etags.get(path));
        if (got === NOT_MODIFIED || got === null) continue;
        // A damaged file still gives up every line that can be read; only the
        // damage counts as not having read it.
        const { events, bad } = parseLog(got.content);
        persist(events);
        if (store.apply(events)) applied += events.length;
        if (bad > 0) throw new Error(`could not read ${bad} line${bad === 1 ? '' : 's'} of ${path}`);
        etags.set(path, got.etag);
      } catch (err) {
        toRead.add(path);                                    // try it again next time;
        failed = err.message;                                // one bad file must not
      }                                                      // stop the rest
    }
    pullError = failed;
    if (failed) {
      // Some of another phone's changes are missing here, so this is not
      // "synced", however recently the folder answered. FR-SYNC-2.
      failures += 1;
      return { applied, ok: false };
    }
    lastPullAt = now();
    failures = 0;
    return { applied, ok: true };
  }

  // No compaction yet. A version that wrote compacted snapshots was undone by
  // the next upload (the store still held every event) and so ran again on
  // every tick once a log was big enough. It comes back only together with a
  // store that drops what it compacts. ARCHITECTURE.md §7.5.

  /**
   * How current is this device? FR-SYNC-2 — never present stale data
   * indistinguishably from current data.
   */
  function status() {
    const { phase } = currentShop(store.events);
    const ticks = unsent.filter((e) => pathFor(e, deviceId).startsWith('shops/'));
    return {
      deviceId,
      phase,
      unsent: unsent.length,
      // Separated because they mean different things to a person: ticks not yet
      // shared are urgent, a recipe edit is not.
      unsentShop: ticks.length,
      /** How long the longest-waiting of those has waited, since the app was opened. */
      unsentShopMs: Math.max(0, ...ticks.map((e) => now() - (queuedAt.get(e) ?? openedAt))),
      lastPullAt,
      lastPushAt,
      lastError: pushError ?? pullError,
      ageMs: lastPullAt === null ? null : now() - lastPullAt,
      // A device with anything still to send or to fetch says so rather than
      // implying it is up to date.
      /** Why the last upload failed, while it is still failing. */
      pushError: unsent.length > 0 ? pushError : null,
      healthy: unsent.length === 0 && pushError === null && pullError === null,
      retryInMs: failures === 0 ? 0 : BACKOFF_MS[Math.min(failures - 1, BACKOFF_MS.length - 1)],
    };
  }

  /**
   * One cycle. The app drives this on an interval; tests drive it directly.
   *
   * One at a time: each upload replaces this device's whole file, so with two
   * on their way together the older could land last and put the shorter file
   * back. Asked for during a cycle, another runs straight after it — one,
   * however many ask — and covers whatever happened meanwhile.
   */
  let running = null;
  let next = null;
  function tick() {
    const again = () => { next = null; return tick(); };
    if (running) return (next ??= running.then(again, again));
    running = (async () => {
      try { return { ...(await pull()), ...(await push()) }; }
      finally { running = null; }
    })();
    return running;
  }

  /**
   * Upload nothing more, because another tab now writes this device's file.
   * Settles when any cycle under way is over.
   */
  async function stop() {
    stopped = true;
    await running;
  }

  /**
   * Poll fast while shopping, lazily otherwise. Ticks propagate in a few
   * seconds; a recipe edit at the kitchen table is not urgent. §7.3.
   */
  function intervalMs() {
    return currentShop(store.events).phase === 'open' ? 3000 : 15000;
  }

  return { record, push, pull, tick, stop, status, intervalMs, pathFor };
}
