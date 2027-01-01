// Sign-in token refresh. Run without a browser: localStorage and fetch are stubbed.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createAuth } from '../src/data/auth.js';

describe('token refresh', () => {
  let calls;
  beforeEach(() => {
    const mem = new Map([['fridgelist.auth', JSON.stringify({ refresh_token: 'r1', access_token: 'old', expiresAt: 0 })]]);
    vi.stubGlobal('localStorage', {
      getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k),
    });
    calls = 0;
    vi.stubGlobal('fetch', async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 5));
      return { ok: true, json: async () => ({ access_token: `new${calls}`, refresh_token: 'r2', expires_in: 3600 }) };
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks Microsoft once when two callers need a token at the same time', async () => {
    const auth = createAuth({ clientId: 'c', redirectUri: 'https://example.test/' });
    const [a, b] = await Promise.all([auth.getToken(), auth.getToken()]);
    expect(calls).toBe(1);
    expect(a).toBe('new1');
    expect(b).toBe('new1');
  });

  it('gives up on a sign-in server that never answers, and asks again next time', async () => {
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', (url, init) => new Promise((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal.reason));
    }));
    const auth = createAuth({ clientId: 'c', redirectUri: 'https://example.test/', limitMs: 20 });
    await expect(auth.getToken()).rejects.toThrow(/did not answer/);
    vi.stubGlobal('fetch', answer);
    expect(await auth.getToken()).toBe('new1');
  });
});

describe('when Microsoft signs the phone out', () => {
  // A sign-in from a web page lasts a day at most, however much it is used.
  let mem; let calls; let answer; let went;
  const refused = (error, status = 400) => () => ({ ok: false, status, text: async () => JSON.stringify({ error, error_description: `AADSTS: ${error}` }) });
  const idToken = `x.${btoa(JSON.stringify({ preferred_username: 'zoë@example.test' }).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`))}.x`;
  const granted = () => ({ ok: true, json: async () => ({ access_token: 'new', refresh_token: 'r2', expires_in: 3600, id_token: idToken }) });
  const phone = () => createAuth({ clientId: 'c', redirectUri: 'https://example.test/' });

  beforeEach(() => {
    mem = new Map([['fridgelist.auth', JSON.stringify({ refresh_token: 'r1', access_token: 'old', expiresAt: 0 })]]);
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('location', { assign: (url) => { went = new URL(url); } });
    calls = 0;
    vi.stubGlobal('fetch', async () => { calls += 1; return answer(); });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['invalid_grant', 'interaction_required'])('says a new sign-in is needed (%s), and stops asking', async (error) => {
    answer = refused(error);
    const auth = phone();
    expect(auth.signInNeeded).toBe(false);
    await expect(auth.getToken()).rejects.toThrow('Microsoft has signed this phone out');
    await expect(auth.getToken()).rejects.toThrow('Microsoft has signed this phone out');
    expect(auth.signInNeeded).toBe(true);
    expect(calls).toBe(1);
  });

  it('does not mistake a passing fault for being signed out', async () => {
    answer = refused('temporarily_unavailable', 503);
    const auth = phone();
    await expect(auth.getToken()).rejects.toThrow(/503/);
    expect(auth.signInNeeded).toBe(false);
    answer = granted;
    expect(await auth.getToken()).toBe('new');
  });

  it('asks which account the first time, and goes straight back to the same one after that', async () => {
    mem.clear();
    await phone().signIn();
    expect(went.searchParams.get('prompt')).toBe('select_account');
    expect(went.searchParams.get('login_hint')).toBeNull();
    expect(went.searchParams.get('scope').split(' ')).toEqual(expect.arrayContaining(['openid', 'profile', 'offline_access', 'Files.ReadWrite.All']));

    mem.set('fridgelist.auth', JSON.stringify({ refresh_token: 'r1', expiresAt: 0 }));
    answer = granted;
    await phone().getToken();
    await phone().signIn();
    expect(went.searchParams.get('login_hint')).toBe('zoë@example.test');
    expect(went.searchParams.get('prompt')).toBeNull();

    phone().signOut();                       // disconnecting is how to change account
    await phone().signIn();
    expect(went.searchParams.get('prompt')).toBe('select_account');
  });

  const DAY = 86400000;
  const signedIn = (ago, more = {}) => mem.set('fridgelist.auth', JSON.stringify({ refresh_token: 'r1', expiresAt: 0, account: 'a@b.test', signedInAt: Date.now() - ago, ...more }));
  const comingBack = (query) => {
    vi.stubGlobal('location', { href: `https://example.test/?${query}`, assign: () => {}, replace: (url) => { went = new URL(url); } });
    vi.stubGlobal('history', { replaceState: () => {} });
  };

  it('renews a sign-in from half a day old, and refreshing does not make it look newer', async () => {
    signedIn(3600000);
    expect(phone().renewalDue).toBe(false);
    signedIn(0.6 * DAY);
    answer = granted;
    const auth = phone();
    await auth.getToken();
    expect(auth.renewalDue).toBe(true);
    signedIn(0.6 * DAY, { account: null });               // nobody to go back to without asking
    expect(phone().renewalDue).toBe(false);
  });

  it('asks nothing of the person, and is done once they are back', async () => {
    signedIn(DAY);
    comingBack('code=again');
    await phone().renew();
    expect([went.searchParams.get('prompt'), went.searchParams.get('login_hint')]).toEqual(['none', 'a@b.test']);
    expect(phone().renewalDue).toBe(false);                // tried: not again at once, whatever happens
    answer = granted;
    const auth = phone();
    expect(await auth.completeSignIn()).toBe(true);
    expect(auth.renewalDue).toBe(false);
    expect(JSON.parse(mem.get('fridgelist.auth')).signedInAt).toBeGreaterThan(Date.now() - 5000);
  });

  it('leaves it to the button when Microsoft needs the person, and says nothing', async () => {
    signedIn(DAY);
    comingBack('error=login_required&error_description=AADSTS50058');
    await phone().renew();
    expect(await phone().completeSignIn()).toBe(false);
    mem.set('fridgelist.renewal', JSON.stringify({ ...JSON.parse(mem.get('fridgelist.renewal')), at: 0 }));
    expect(phone().renewalDue).toBe(false);
    answer = granted;                                       // they press it
    comingBack('code=x');
    await phone().signIn();
    await phone().completeSignIn();
    signedIn(DAY);
    expect(phone().renewalDue).toBe(true);
  });

  it('knows no signal from being signed out', async () => {
    signedIn(DAY);
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    expect(await phone().reachable()).toBe(false);
    vi.stubGlobal('fetch', async () => answer());
    answer = refused('invalid_grant');
    expect(await phone().reachable()).toBe(true);
  });
});
