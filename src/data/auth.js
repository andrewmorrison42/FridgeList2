// Microsoft sign-in for a static page. ARCHITECTURE.md §3.3.
//
// Authorisation code flow with PKCE — the only flow appropriate for a public
// client that cannot keep a secret. The client id is public by design; PKCE is
// what makes that safe, since an intercepted code is useless without the
// verifier that never leaves this device.
//
// Written by hand rather than pulled from a CDN: it is about seventy lines of
// a well-specified flow, and it keeps the app's "no runtime dependencies" rule
// (D7) genuinely true rather than nearly true.

import { withLimit } from './limit.js';

const AUTHORITY = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
// Files.ReadWrite.All, not Files.ReadWrite: each person signs in as
// themselves, and the household folder is in one person's OneDrive, shared
// with the rest. Files.ReadWrite reaches only files the signer owns, so
// everyone but the owner could not open it. The app itself only ever touches
// the one folder (data/onedrive.js); the earlier app asks for the same.
// openid and profile say which account signed in, to go straight back to it.
const SCOPES = 'openid profile Files.ReadWrite.All offline_access User.Read';
// What a sign-in from before 0.7.0 was granted, and so what its refresh may ask for.
const OLD_SCOPES = 'Files.ReadWrite offline_access User.Read';
const KEY = 'fridgelist.auth';
// Microsoft ends a sign-in after 24 hours. Renewed from half that, one made when
// the app is opened lasts the shop that follows.
const RENEW_AFTER_MS = 12 * 3600000;
// The last time a renewal was tried, and whether Microsoft said it needs the
// person. Kept on the phone: whatever goes wrong, it cannot go round in circles.
const RENEWAL = 'fridgelist.renewal';
const TRY_AGAIN_MS = 3600000;
// Microsoft's ways of saying that only the person can put this right.
const NEEDS_PERSON = ['invalid_grant', 'interaction_required', 'login_required', 'consent_required'];

/**
 * Microsoft has ended the sign-in. It does so a day after each one, for any app
 * that is only a web page, however much it is used.
 */
export class SignInNeeded extends Error {
  constructor() { super('Microsoft has signed this phone out'); }
}

const renewal = () => { try { return JSON.parse(localStorage.getItem(RENEWAL) ?? '{}'); } catch { return {}; } };
const noteRenewal = (r) => { try { localStorage.setItem(RENEWAL, JSON.stringify(r)); return true; } catch { return false; } };

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const save = (t) => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* private window */ } };
const forget = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };

/** The account an id token is for. Only a hint for the next sign-in, so not verified. */
function accountOf(idToken) {
  try {
    const bytes = Uint8Array.from(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)).preferred_username ?? null;
  } catch { return null; }
}

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function challengeFor(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(digest);
}

const randomVerifier = () => b64url(crypto.getRandomValues(new Uint8Array(48)));

export function createAuth({ clientId, redirectUri = location.origin + location.pathname, limitMs = 20000 }) {
  let tokens = load();
  let refreshing = null;          // one refresh at a time, shared by every caller
  let signedOut = false;          // Microsoft has said so; asking again will not help

  async function exchange(body) {
    const t = await withLimit('Microsoft sign-in', limitMs, async (signal) => {
      const res = await fetch(`${AUTHORITY}/token`, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, ...body }),
      });
      if (res.ok) return res.json();
      const text = await res.text();
      let code = null;
      try { code = JSON.parse(text).error; } catch { /* not one of Microsoft's answers */ }
      if (body.grant_type === 'refresh_token' && NEEDS_PERSON.includes(code)) {
        signedOut = true;
        throw new SignInNeeded();
      }
      throw new Error(`sign-in failed (${res.status}): ${text}`);
    });
    signedOut = false;
    // A refresh keeps asking for what was granted: asking for more than that
    // would fail until the person signs in again and agrees to it.
    tokens = { ...t, requested: body.scope ?? tokens?.requested ?? OLD_SCOPES, account: accountOf(t.id_token) ?? tokens?.account ?? null,
      // Refreshing does not make a sign-in last longer; only signing in does.
      signedInAt: body.grant_type === 'authorization_code' ? Date.now() : tokens?.signedInAt ?? null,
      expiresAt: Date.now() + (t.expires_in - 120) * 1000 };
    save(tokens);
    return tokens;
  }

  const refresh = () => (refreshing ??= exchange({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, scope: tokens.requested ?? OLD_SCOPES })
    .finally(() => { refreshing = null; }));

  async function leave(go, asking) {
    const verifier = randomVerifier();
    sessionStorage.setItem('fridgelist.pkce', verifier);
    const params = new URLSearchParams({
      client_id: clientId, response_type: 'code', redirect_uri: redirectUri,
      scope: SCOPES, code_challenge: await challengeFor(verifier), code_challenge_method: 'S256', ...asking,
    });
    go(`${AUTHORITY}/authorize?${params}`);
  }

  return {
    get connected() { return !!tokens?.refresh_token; },

    /** Signed in before shared folders were supported: sign in again to reach one. */
    get needsSharedAccess() { return !!tokens?.refresh_token && !(tokens.requested ?? OLD_SCOPES).includes('Files.ReadWrite.All'); },

    /** Signed out by Microsoft: nothing will sync until the person signs in again. */
    get signInNeeded() { return signedOut; },

    /**
     * Send the browser to Microsoft. Returns to `redirectUri` with a code —
     * usually at once, when signing in again to the same account.
     */
    async signIn() {
      // The first time, always ask which account: a phone already signed in
      // to one Microsoft account (a child's own, say) must be able to choose.
      // After that, go back to the one chosen. Disconnecting forgets it.
      await leave((url) => location.assign(url), tokens?.account ? { login_hint: tokens.account } : { prompt: 'select_account' });
    },

    /** Has the sign-in run out, or gone far enough that it might before they are done? */
    get renewalDue() {
      if (!tokens?.refresh_token || !tokens.account) return false;
      const last = renewal();
      if (last.refused || Date.now() - (last.at ?? 0) < TRY_AGAIN_MS) return false;
      return signedOut || Date.now() - (tokens.signedInAt ?? 0) > RENEW_AFTER_MS;
    },

    /** Is Microsoft answering? With no signal, leaving for it would strand them on an error page. */
    async reachable() {
      try { await refresh(); return true; } catch (err) { return err instanceof SignInNeeded; }
    },

    /**
     * Sign in again without asking anything: there and straight back. If
     * Microsoft needs the person it says so (prompt=none) rather than showing
     * them a page, and the Sign in again button is there for when it matters.
     */
    async renew() {
      if (!noteRenewal({ at: Date.now() })) return;      // cannot remember trying: do not start
      sessionStorage.setItem('fridgelist.renewing', '1');
      await leave((url) => location.replace(url), { login_hint: tokens.account, prompt: 'none' });
    },

    /**
     * Complete a sign-in if we have just come back from Microsoft.
     * Returns true if this call consumed a code.
     */
    async completeSignIn() {
      const url = new URL(location.href);
      const code = url.searchParams.get('code');
      const error = url.searchParams.get('error_description') ?? url.searchParams.get('error');
      const renewing = sessionStorage.getItem('fridgelist.renewing');
      sessionStorage.removeItem('fridgelist.renewing');
      if (renewing && error) {
        history.replaceState({}, '', redirectUri);
        if (NEEDS_PERSON.includes(url.searchParams.get('error'))) noteRenewal({ at: Date.now(), refused: true });
        return false;                        // nobody asked for it, so nobody is told
      }
      if (error) { history.replaceState({}, '', redirectUri); throw new Error(error); }
      if (!code) return false;
      const verifier = sessionStorage.getItem('fridgelist.pkce');
      history.replaceState({}, '', redirectUri);        // keep the code out of history
      if (!verifier) throw new Error('sign-in could not be completed on this device');
      sessionStorage.removeItem('fridgelist.pkce');
      await exchange({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier, scope: SCOPES });
      noteRenewal({});
      return true;
    },

    /**
     * A current access token, refreshing silently when it has expired.
     * Fails with SignInNeeded once Microsoft ends the sign-in.
     */
    async getToken() {
      if (!tokens?.refresh_token) throw new Error('not signed in');
      if (Date.now() < (tokens.expiresAt ?? 0)) return tokens.access_token;
      if (signedOut) throw new SignInNeeded();
      return (await refresh()).access_token;
    },

    signOut() { tokens = null; forget(); },
  };
}
