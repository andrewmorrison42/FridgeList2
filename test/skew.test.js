// Phones on different versions of the app. They update when each is next
// opened with signal, so a newer phone's changes will reach an older one.

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createDevice } from '../src/core/events.js';
import { createStore } from '../src/core/store.js';
import { compact, isDone } from '../src/core/merge.js';
import { currentShop } from '../src/core/shop.js';
import { createMemoryStorage } from '../src/data/storage.js';
import { createSync } from '../src/data/sync.js';
import { run, shuffle, snapshot, LINES } from './harness.js';

/** An event of a type this version has never heard of. */
const fromTheFuture = (dev = 'new', seq = 1, payload = { shopId: 's1', ingredientId: 'flour', price: 3 }) =>
  ({ id: `${dev}-${String(seq).padStart(4, '0')}`, dev, seq, deps: { [dev]: seq }, ts: '2027-01-01T00:00:00.000Z', type: 'line.priced', payload });

function phone(storage, id, saved = []) {
  const store = createStore(saved);
  const device = createDevice(id).observe(store.events);
  const kept = [...saved];
  const sync = createSync({ storage, store, deviceId: id, persist: (events) => kept.push(...events) });
  return { store, sync, kept,
    tick: (line) => sync.record(device.observe(store.events).emit('line.done', { shopId: 's1', ingredientId: line, done: true }, 'open')) };
}
const LOG = 'shops/s1/log/new.jsonl';
const text = (...events) => events.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n');

describe('a change of a kind this version does not know', () => {
  it('does not stop the list working, now or after the app is reopened', async () => {
    const storage = createMemoryStorage();
    const milk = createDevice('new').observe([fromTheFuture()]).emit('line.done', { shopId: 's1', ingredientId: 'milk', done: true }, 'open');
    await storage.write(LOG, text(fromTheFuture(), milk));

    const old = phone(storage, 'old');
    await old.sync.tick();
    old.tick('flour');
    await old.sync.tick();
    expect(old.sync.status().healthy).toBe(true);
    for (const line of ['milk', 'flour']) expect(isDone(old.store.events, 's1', line)).toBe(true);

    const reopened = phone(storage, 'old', old.kept);
    expect(currentShop(reopened.store.events).phase).toBe('draft');
    for (const line of ['milk', 'flour']) expect(isDone(reopened.store.events, 's1', line)).toBe(true);
  });

  it('is kept, so that updating the app is all it takes to use it', async () => {
    const storage = createMemoryStorage();
    await storage.write(LOG, text(fromTheFuture()));
    const old = phone(storage, 'old');
    await old.sync.tick();
    expect(old.kept).toEqual([fromTheFuture()]);
    expect(old.store.events).toEqual([fromTheFuture()]);
    expect(compact(old.store.events)).toEqual([fromTheFuture()]);
  });

  it('never changes the answer to anything else', () => {
    const opArb = fc.record({ kind: fc.constantFrom('tick', 'untick', 'add', 'sync'), dev: fc.nat(3), other: fc.nat(3), line: fc.constantFrom(...LINES) });
    fc.assert(fc.property(fc.array(opArb, { minLength: 1, maxLength: 30 }), fc.nat(), (ops, seed) => {
      const { all } = run({ nDevices: 3, ops });
      const mixed = shuffle([...all, fromTheFuture('new', 1), fromTheFuture('new', 2, null)], seed);
      expect(snapshot(mixed)).toBe(snapshot(all));
      expect(snapshot(compact(mixed))).toBe(snapshot(all));
    }), { numRuns: 300 });
  });
});

describe('a damaged file', () => {
  it('still gives up every line that can be read, and is not called synced', async () => {
    const storage = createMemoryStorage();
    const good = createDevice('new').emit('line.done', { shopId: 's1', ingredientId: 'milk', done: true }, 'open');
    await storage.write(LOG, text('{"id":"new-0002","dev":', 'null', '{}', good));
    const old = phone(storage, 'old');
    await old.sync.tick();
    expect(isDone(old.store.events, 's1', 'milk')).toBe(true);
    expect(old.kept).toEqual([good]);
    expect(old.sync.status().healthy).toBe(false);
    expect(old.sync.status().lastError).toMatch(/3 lines .*new\.jsonl/);

    await storage.write(LOG, text(good));             // the other phone writes its file again
    await old.sync.tick();
    expect(old.sync.status().healthy).toBe(true);
  });
});
