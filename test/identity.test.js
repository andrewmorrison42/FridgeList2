// Which device this is. Its id is what its own file in the folder is named
// for, and that file is replaced whole with what this device remembers — so an
// id must never outlive the memory that goes with it.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { deviceIdentity } from '../src/data/persist.js';

describe('device identity', () => {
  beforeEach(() => {
    const mem = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is kept from one opening to the next', () => {
    const first = deviceIdentity({ remembers: false });
    expect(deviceIdentity({ remembers: true }).id).toBe(first.id);
    expect(deviceIdentity({ remembers: true }).id).toBe(first.id);
  });

  it('starts again when the browser has lost what this device did, but keeps its name', () => {
    const first = deviceIdentity({ remembers: false });
    localStorage.setItem('fridgelist.nickname', '"Dad\'s phone"');
    const after = deviceIdentity({ remembers: false });
    expect(after.id).not.toBe(first.id);
    expect(after.nickname).toBe("Dad's phone");
    expect(deviceIdentity({ remembers: true }).id).toBe(after.id);
  });

  it('is for this session only when nothing can be saved, leaving the real one alone', () => {
    const real = deviceIdentity({ remembers: false });
    expect(deviceIdentity({ remembers: false, canSave: false }).id).not.toBe(real.id);
    expect(deviceIdentity({ remembers: true }).id).toBe(real.id);
  });
});
