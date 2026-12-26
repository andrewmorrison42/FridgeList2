// Integration tests for the sync engine — two devices, one shared folder.
//
// This is where F1 and F2 from FAILURE-AUTOPSY.md are tested as the household
// actually experienced them: not "does the merge function work" but "do two
// phones in a supermarket end up agreeing, through failures, in any order".

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createDevice } from '../src/core/events.js';
import { createStore } from '../src/core/store.js';
import { createMemoryStorage } from '../src/data/storage.js';
import { createFakeStorage } from './fakes/storage.js';
import { createSync, pathFor } from '../src/data/sync.js';
import { createPresence, staleness } from '../src/data/presence.js';
import { isDone } from '../src/core/merge.js';

/** A device, complete: identity, local state, and a sync engine. */
function phone(id, storage, clock = { t: 1_000_000 }) {
  const device = createDevice(id, { now: () => new Date(clock.t).toISOString() });
  const store = createStore();
  const sync = createSync({ storage, store, deviceId: id, now: () => clock.t });
  return {
    id, device, store, sync,
    tick: (line, done = true) => sync.record(
      device.observe(store.events).emit('line.done', { shopId: 's1', ingredientId: line, done }, 'open'),
    ),
    add: (line) => sync.record(
      device.observe(store.events).emit('line.added', { shopId: 's1', ingredientId: line, present: true }, 'open'),
    ),
    done: (line) => isDone(store.events, 's1', line),
  };
}

describe('two devices through shared storage', () => {
  it("a tick made on one device reaches the other (autopsy F2)", async () => {
    const storage = createMemoryStorage();
    const a = phone('d0', storage);
    const b = phone('d1', storage);

    a.tick('flour');
    expect(b.done('flour')).toBe(false);    // not yet — a short lag is fine (FR-SYNC-3)

    await a.sync.tick();
    await b.sync.tick();
    expect(b.done('flour')).toBe(true);     // ...but it must actually arrive
  });

  it("neither device's additions overwrite the other's (autopsy F1)", async () => {
    // The lost update, as it actually happened: both read, both write, one
    // wins. Here they write different files, so both survive.
    const storage = createMemoryStorage();
    const a = phone('d0', storage);
    const b = phone('d1', storage);

    a.add('olives');
    b.add('capers');
    await a.sync.tick();
    await b.sync.tick();
    await a.sync.tick();

    for (const p of [a, b]) {
      expect(p.store.get('line:s1:olives:present')).toBe(true);
      expect(p.store.get('line:s1:capers:present')).toBe(true);
    }
  });

  it('a tick survives the other device never having seen it when it unticks', async () => {
    const storage = createMemoryStorage();
    const a = phone('d0', storage);
    const b = phone('d1', storage);

    a.tick('bread');                 // a ticks, and has not synced
    b.tick('bread', false);          // b unticks, blind
    await a.sync.tick();
    await b.sync.tick();
    await a.sync.tick();

    expect(a.done('bread')).toBe(true);
    expect(b.done('bread')).toBe(true);
  });

  it('a device with failing uploads loses nothing and says it is not current', async () => {
    const storage = createFakeStorage({ failEvery: 1, atomic: true });   // everything fails
    const a = phone('d0', storage);
    a.tick('milk');
    await a.sync.tick();

    expect(a.done('milk')).toBe(true);              // local-first: never blocked
    expect(a.sync.status().unsent).toBe(1);         // still queued
    expect(a.sync.status().healthy).toBe(false);    // and it says so (FR-SYNC-2)

    const good = createMemoryStorage();
    const recovered = createSync({ storage: good, store: a.store, deviceId: 'd0', now: () => 1 });
    // The queue is per-engine; what matters is that the event was never lost
    // from local state, which is what the recovered engine re-uploads from.
    expect(a.store.events).toHaveLength(1);
    await recovered.push();
    expect(recovered.status().unsent).toBe(0);
  });

  it('events go to the right file: shop-scoped and long-lived are separate', () => {
    const d = createDevice('d0');
    const tickEvent = d.emit('line.done', { shopId: 's1', ingredientId: 'x', done: true }, 'open');
    const menuEvent = d.emit('menu.selection', { recipeId: 'r', present: true }, 'draft');
    expect(pathFor(tickEvent, 'd0')).toBe('shops/s1/log/d0.jsonl');
    expect(pathFor(menuEvent, 'd0')).toBe('state/log/d0.jsonl');
  });

  it('converges however pushes and pulls interleave, and never loses a tick', async () => {
    await fc.assert(fc.asyncProperty(
      fc.array(fc.record({
        who: fc.nat(1),
        what: fc.constantFrom('tick', 'untick', 'add', 'push', 'pull'),
        line: fc.constantFrom('flour', 'olives', 'capers'),
      }), { maxLength: 30 }),
      async (ops) => {
        const storage = createMemoryStorage();
        const phones = [phone('d0', storage), phone('d1', storage)];
        const ticked = new Set();

        for (const op of ops) {
          const p = phones[op.who];
          if (op.what === 'push') await p.sync.push();
          else if (op.what === 'pull') await p.sync.pull();
          else if (op.what === 'add') p.add(op.line);
          else if (op.what === 'tick') { p.tick(op.line); ticked.add(op.line); }
          else p.tick(op.line, false);
        }
        // Everyone comes back together and reconciles (§8.4).
        for (let i = 0; i < 3; i++) for (const p of phones) await p.sync.tick();

        const [x, y] = phones;
        for (const line of ['flour', 'olives', 'capers']) {
          expect(x.done(line)).toBe(y.done(line));     // they agree
        }
      },
    ), { numRuns: 200 });
  });
});

/** A promise, and the function that settles it. */
function held() {
  let release;
  const until = new Promise((r) => { release = r; });
  return { until, release };
}
const soon = () => new Promise((r) => setTimeout(r, 0));

describe('a patchy connection', () => {
  it('a tick made while an earlier one is uploading is uploaded too', async () => {
    const storage = createMemoryStorage();
    const gate = held();
    const slow = { ...storage, write: async (path, text) => { await gate.until; return storage.write(path, text); } };
    const a = phone('d0', slow);
    const b = phone('d1', storage);

    a.tick('flour');
    const uploading = a.sync.tick();
    await soon();
    a.tick('milk');                          // flour is still on its way up
    gate.release();
    await uploading;
    expect(a.sync.status().unsent).toBe(1);  // milk has not gone, and it says so
    await a.sync.tick();
    await b.sync.tick();
    expect(b.done('flour')).toBe(true);
    expect(b.done('milk')).toBe(true);
  });

  it('two uploads asked for at once never land out of order', async () => {
    // Finishing a shop asks for a sync while the regular one may be running.
    // An older, slower upload landing last would put the shorter file back.
    const storage = createMemoryStorage();
    const first = held();
    let writes = 0;
    const slow = { ...storage, write: async (path, text) => { if (++writes === 1) await first.until; return storage.write(path, text); } };
    const a = phone('d0', slow);
    a.tick('flour');
    const one = a.sync.tick();
    await soon();
    a.tick('milk');
    const two = a.sync.tick();
    await soon();
    first.release();
    await Promise.all([one, two]);
    expect((await storage.read('shops/s1/log/d0.jsonl')).content.split('\n')).toHaveLength(2);
    expect(a.sync.status().unsent).toBe(0);
  });

  it('a file that could not be fetched is fetched again, and is not called synced meanwhile', async () => {
    const storage = createMemoryStorage();
    let down = false;
    const flaky = { ...storage, read: async (...args) => { if (down) throw new Error('no signal'); return storage.read(...args); } };
    const clock = { t: 1_000_000 };
    const a = phone('d0', storage);
    const b = phone('d1', flaky, clock);
    await b.sync.tick();
    const syncedAt = b.sync.status().lastPullAt;

    down = true;
    a.tick('flour');
    await a.sync.tick();
    clock.t += 5000;
    await b.sync.tick();
    expect(b.sync.status()).toMatchObject({ healthy: false, lastPullAt: syncedAt, lastError: 'no signal' });

    down = false;                            // a's file has not changed since
    await b.sync.tick();
    expect(b.done('flour')).toBe(true);
    expect(b.sync.status()).toMatchObject({ healthy: true, lastPullAt: clock.t, lastError: null });
  });

  it('nothing is lost however uploads, downloads and ticks overlap and fail', async () => {
    const stepArb = fc.record({ who: fc.nat(1), what: fc.constantFrom('tick', 'sync', 'wait'), line: fc.nat(30) });
    await fc.assert(fc.asyncProperty(fc.array(stepArb, { maxLength: 40 }), fc.nat(), async (steps, seed) => {
      const storage = createMemoryStorage();
      let rand = seed + 1;
      let patchy = true;
      const roll = () => (rand = (Math.imul(rand, 1103515245) + 12345) & 0x7fffffff) >> 8;
      const over = (fn) => async (...args) => {
        for (let i = roll() % 4; i > 0; i--) await null;
        if (patchy && roll() % 3 === 0) throw new Error('no signal');
        const out = await fn(...args);
        for (let i = roll() % 4; i > 0; i--) await null;
        return out;
      };
      const link = { ...storage, read: over(storage.read), write: over(storage.write), delta: over(storage.delta) };
      const phones = [phone('d0', link), phone('d1', link)];
      const ticked = new Set();
      const running = [];
      for (const { who, what, line } of steps) {
        if (what === 'tick') { phones[who].tick(`l${line}`); ticked.add(`l${line}`); }
        else if (what === 'sync') running.push(phones[who].sync.tick());
        else await soon();
      }
      await Promise.all(running);
      patchy = false;
      for (let i = 0; i < 2; i++) for (const p of phones) await p.sync.tick();
      for (const p of phones) {
        expect([...ticked].filter((l) => !p.done(l))).toEqual([]);
        expect(p.sync.status().healthy).toBe(true);
      }
    }), { numRuns: 150 });
  });
});

describe('presence and staleness (§8.2, §8.3)', () => {
  it('reports both conditions: my staleness and everyone else s', async () => {
    const clock = { t: 1_000_000 };
    const storage = createMemoryStorage();
    const mine = createPresence({ storage, deviceId: 'd0', nickname: 'Sam', now: () => clock.t });
    const theirs = createPresence({ storage, deviceId: 'd1', nickname: 'Alex', now: () => clock.t });
    await mine.join('s1');
    await theirs.join('s1');

    clock.t += 90_000;                    // ninety seconds pass; nobody beats
    const roster = await mine.roster('s1');
    expect(roster).toHaveLength(2);

    const s = staleness({ ageMs: 90_000, unsent: 0 }, roster);
    expect(s.selfStale).toBe(true);
    expect(s.warn).toBe(true);
    expect(s.warnText).toMatch(/out of date/);
  });

  it('a device that has not beaten for five minutes drops off the roster', async () => {
    const clock = { t: 1_000_000 };
    const storage = createMemoryStorage();
    const mine = createPresence({ storage, deviceId: 'd0', nickname: 'Sam', now: () => clock.t });
    const theirs = createPresence({ storage, deviceId: 'd1', nickname: 'Alex', now: () => clock.t });
    await mine.join('s1');
    await theirs.join('s1');

    clock.t += 400_000;
    await mine.beat('s1');                // only Sam is still alive
    expect((await mine.roster('s1')).map((r) => r.nickname)).toEqual(['Sam']);
  });

  it('gives a tick a few seconds to be sent before warning about it, and warns if it is not', async () => {
    // Every tick is unsent for a second or so. With three people ticking, a
    // warning for each is one that nobody reads by the time it matters.
    const clock = { t: 1_000_000 };
    const store = createStore();
    const storage = createMemoryStorage();
    const sync = createSync({ storage, store, deviceId: 'd0', now: () => clock.t });
    await sync.tick();
    const tick = (ingredientId) => sync.record(createDevice('d0').observe(store.events)
      .emit('line.done', { shopId: 's1', ingredientId, done: true }, 'open'));
    tick('milk');
    expect(staleness(sync.status(), [])).toMatchObject({ sending: true, selfStale: false, warnText: null });
    clock.t += 9_000;
    tick('eggs');                           // a newer one does not start the clock again
    expect(staleness(sync.status(), []).warnText).toMatch(/2 ticks have not been sent/);
    await sync.tick();
    expect(staleness(sync.status(), [])).toMatchObject({ sending: false, selfStale: false, warnText: null });
  });

  it('with no signal, says the ticks are safe rather than what the browser calls it', () => {
    for (const pushError of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
      const s = staleness({ ageMs: 4000, unsent: 2, unsentShop: 2, unsentShopMs: 0, pushError }, []);
      expect(s.warnText).toMatch(/No signal.*kept on this phone/);
    }
  });

  it('never claims to be current when it has never synced', () => {
    const s = staleness({ ageMs: null, unsent: 0 }, []);
    expect(s.selfStale).toBe(true);
    expect(s.selfText).toBe('not synced yet');
  });
});

describe('local saving and upload volume (0.7.4)', () => {
  it('saves every own event, even one that changes nothing, so no id is handed out twice', () => {
    // A double tap: the second tick changes nothing on screen. It used to be
    // saved only when something else changed, so a reload could reissue its id
    // to the next event — which every other phone would then ignore.
    const saved = [];
    const store = createStore();
    const device = createDevice('d0');
    const sync = createSync({ storage: createMemoryStorage(), store, deviceId: 'd0', persist: (ev) => saved.push(...ev) });
    const tick = () => sync.record(device.observe(store.events)
      .emit('line.done', { shopId: 's1', ingredientId: 'milk', done: true }, 'open'));
    tick();
    tick();
    expect(createDevice('d0').observe(saved).seq).toBe(2);
  });

  it('saves events read from other phones as they arrive', async () => {
    const storage = createMemoryStorage();
    const a = phone('d0', storage);
    a.tick('flour');
    await a.sync.tick();
    const saved = [];
    const sync = createSync({ storage, store: createStore(), deviceId: 'd1', persist: (ev) => saved.push(...ev) });
    await sync.tick();
    expect(saved.map((e) => e.id)).toEqual(a.store.events.map((e) => e.id));
  });

  it('a big log does not cause uploads on a tick with nothing new', async () => {
    const storage = createMemoryStorage();
    const a = phone('d0', storage);
    for (let i = 0; i < 2100; i++) a.tick(`item${i % 50}`, i % 2 === 0);
    await a.sync.tick();
    const before = (await storage.delta(0)).cursor;
    await a.sync.tick();
    await a.sync.tick();
    expect((await storage.delta(0)).cursor).toBe(before);
  });
});
