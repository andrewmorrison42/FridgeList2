// Application wiring: identity, storage, store, sync, presence, actions.
//
// This module owns every side effect. The rule that made FR-SYNC-7 testable is
// worth keeping as the code grows: state handling stays in core/, and adapters
// stay dumb. Nothing here decides how a conflict resolves — that lives in
// merge.js and nowhere else (§5.4), so that every such decision is somewhere a
// property test is watching.

import { createStore } from '../core/store.js';
import { doubleTicked, openWaitList } from '../core/merge.js';
import { currentShop, nextShopId, permissions, explainRefusal, anyTicked } from '../core/shop.js';
import { cookHistory } from '../core/library.js';
import { initialsFor } from '../core/initials.js';
import { selections, carryOverTransitions, weeksLeft, COOKED } from '../core/carryover.js';
import { generate, freeTextId, STAPLES } from '../core/generate.js';
import { createDevice } from '../core/events.js';
import { createMemoryStorage } from '../data/storage.js';
import { createDrive, createOneDriveStorage, createOneDriveFiles } from '../data/onedrive.js';
import { createAuth } from '../data/auth.js';
import { createSync } from '../data/sync.js';
import { createPresence, staleness } from '../data/presence.js';
import { openLocal, deviceIdentity, local } from '../data/persist.js';
import { createRecipeSource } from '../data/recipes.js';
import { applyDraft } from '../core/recipes-format.js';
import { createWakeLock } from './wakelock.js';
import { VERSION, RELEASED } from '../version.js';

const SEED = 'data/recipes-data.reviewed.json';

/** The recipe file this device uses: as set in Setup, or recipes-data.json in the folder. */
export function recipesPath(config) {
  const set = (config.recipesFile ?? '').trim();
  if (set) return set.startsWith('/') ? set : `/${set}`;
  return `${config.folder.replace(/\/+$/, '')}/recipes-data.json`;
}

/** Per-device configuration. Never shared — it only decides how this phone reaches the folder. */
export function readConfig() {
  return {
    clientId: local.get('clientId', ''),
    folder: local.get('folder', '/FridgeList'),
    storageMode: local.get('storageMode', 'local'),
    recipesFile: local.get('recipesFile', ''),
    authError: null,
  };
}

export async function createApp({ storage } = {}) {
  const config = readConfig();

  // Storage is chosen here and nowhere else: nothing above this line knows
  // which backend it has (§15.2). Without a client id the app runs entirely on
  // this device, which is also how it degrades if the backend is unreachable.
  let auth = null;
  let drive = null;
  if (!storage && config.clientId) {
    auth = createAuth({ clientId: config.clientId });
    try {
      await auth.completeSignIn();
    } catch (err) {
      config.authError = err.message;
    }
    if (auth.connected) {
      // One view of OneDrive for this account, shared by the logs and the
      // recipe file, so the household folder is found once — through the
      // shortcut to it if it is someone else's (data/onedrive.js).
      drive = createDrive({ getToken: () => auth.getToken(), pins: local.get('folderPins', {}) });
      storage = createOneDriveStorage({ drive, root: config.folder });
      config.storageMode = 'onedrive';
    }
  }
  storage = storage ?? createMemoryStorage();
  const persisted = await openLocal();
  const remembered = await persisted.all();
  const identity = deviceIdentity({ remembers: remembered.length > 0, canSave: !persisted.isMemoryOnly });
  const store = createStore(remembered);
  const device = createDevice(identity.id);
  device.observe(store.events);

  // Recipes come from a file, not the event log (§12): the household's own
  // recipes-data.json when connected, shared with the earlier app; otherwise a
  // copy on this device started from the seed.
  const recipes = createRecipeSource({
    file: drive ? createOneDriveFiles({ drive }) : null,
    path: recipesPath(config),
    cache: persisted.files,
    fetchSeed: async () => {
      const res = await fetch(SEED);
      if (!res.ok) throw new Error(`${SEED}: ${res.status}`);
      return res.text();
    },
  });
  await recipes.init();

  // Everything that reaches local state is saved on this device as it arrives,
  // so a closed tab loses nothing and the next open is instant (§7.1).
  let saved = Promise.resolve();       // settles when everything so far is saved
  const sync = createSync({
    storage, store, deviceId: identity.id,
    persist: (events) => { saved = Promise.allSettled([saved, persisted.put(events)]); },
  });
  const presence = createPresence({ storage, deviceId: identity.id, nickname: () => identity.nickname });

  let roster = [];
  let timer = null;

  /**
   * This device, having seen everything on its screen — including what has just
   * arrived from the others. Every action is made through this: an untick that
   * has not "seen" the tick it undoes counts as concurrent with it, and loses.
   */
  const me = () => device.observe(store.events);

  /** Record events: local state and screen first, upload after (§7.1). */
  let loop = null;               // the sync loop, once started
  const record = (events) => {
    const out = sync.record(events);
    // Send it now rather than at the next scheduled check, which while
    // planning is a while off: "Start shopping" should reach the others in
    // seconds. Coalesced, so a burst of taps is one upload.
    if (loop) { clearTimeout(timer); timer = setTimeout(loop, 400); }
    return out;
  };

  const app = {
    identity, store, sync, presence, storage, config, auth, recipes, drive,
    /** Which folder this account reaches, for Setup: { state, found, shared, owner, alsoShared, error }. */
    folder: { state: drive ? 'checking' : 'none' },
    version: VERSION, released: RELEASED,
    wake: createWakeLock(),

    get shop() { return currentShop(store.events); },
    get can() { return permissions(store.events); },
    get library() { return recipes.library; },
    get selections() { return selections(store.events); },
    get history() { return cookHistory(store.events); },
    get roster() { return roster; },
    get staleness() { return staleness(sync.status(), roster); },
    /** Microsoft has ended this phone's sign-in: nothing syncs until the person signs in again. */
    get signInNeeded() { return !!auth?.signInNeeded; },
    /** Has this phone been given a name? Until then it goes by its random id. */
    get named() { return identity.nickname !== identity.id; },
    /** Working with the others, rather than on this phone alone. */
    get shared() { return !!drive; },
    why: (action) => explainRefusal(store.events, action),

    /** The generated list for the current shop, derived — never stored (§5.5). */
    list() {
      const { id } = currentShop(store.events);
      const prefix = `line:${id}:`;
      const said = (what) => new Set(
        [...store.state].filter(([k, v]) => k.startsWith(prefix) && k.endsWith(`:${what}`) && v.value === true)
          .map(([k]) => k.slice(prefix.length, -what.length - 1)),
      );
      const out = generate(this.library, {
        events: store.events, shopId: id, waitList: this.waitList(), added: said('present'),
      });
      const have = said('suppressed');
      const ticked = said('done');
      out.lines = out.lines.map((l) => {
        if (!have.has(l.ingredientId) || ticked.has(l.ingredientId)) return l;
        // "Have it" settled what was asked for then, the Wait List included. An
        // item on the Wait List now was asked for since: that much is needed.
        const sources = l.sources.filter((s) => s.kind === 'waitlist' || s.kind === 'missed');
        return sources.length > 0 && { ...l, sources, qty: sources.reduce((sum, s) => sum + s.qty, 0) };
      }).filter(Boolean);
      // A ticked line is always on the list, even if what it was for has gone
      // (§5.9): someone has it in their trolley, and their tick must be seen.
      for (const lineId of ticked) {
        if (out.lines.some((l) => l.ingredientId === lineId)) continue;
        const i = out.atHome.findIndex((l) => l.ingredientId === lineId);
        if (i >= 0) out.lines.push(...out.atHome.splice(i, 1));
        if (out.lines.some((l) => l.ingredientId === lineId)) continue;
        const ing = this.library.ingredients.get(lineId);
        out.lines.push({
          shopId: id, ingredientId: lineId, name: ing?.name ?? lineId.replace(/^x-/, '').replace(/-/g, ' '),
          unit: ing?.shoppingUnit ?? 'qty', category: ing?.category ?? 'Other', aisle: ing?.aisle ?? 'Wait list',
          preference: null, qty: 0, sources: [], gone: true,
        });
      }
      return out;
    },

    waitList() {
      return openWaitList(store.state, (p) => p.ingredientId ?? freeTextId(p.text)).map(({ id, payload: p }) =>
        ({ id, ingredientId: p.ingredientId ?? null, text: p.text ?? null, note: p.note ?? null, qty: p.qty ?? 1,
          needs: p.needs ?? null }));
    },

    /**
     * What each recipe is still short of: missed at a shop, and not ticked in
     * this one or taken off the Wait List since.
     * @returns {Map<recipeId, string[]>} ingredient names
     */
    missing() {
      const { id } = currentShop(store.events);
      const out = new Map();
      for (const item of this.waitList()) {
        if (!item.needs || store.state.get(`line:${id}:${item.ingredientId}:done`)?.value === true) continue;
        const name = this.library.ingredients.get(item.ingredientId)?.name ?? item.ingredientId;
        for (const { recipeId } of item.needs) out.set(recipeId, [...(out.get(recipeId) ?? []), name]);
      }
      return out;
    },

    /**
     * Has anyone started planning the next shop? Said for everyone, by putting
     * the staples on it (which is also what an older version of the app does),
     * or by a meal already chosen for it.
     */
    get planning() {
      const { id, phase } = currentShop(store.events);
      return phase !== 'open' && (store.get(`line:${id}:${STAPLES}:present`) === true
        || [...selections(store.events).values()].some((s) => weeksLeft(s, id) === 0));
    },

    startPlanning() {
      return this.addLine(STAPLES);
    },

    /** Started by mistake: the staples come off again. Only while no meal is chosen. */
    stopPlanning() {
      const { id, phase } = currentShop(store.events);
      return record(me().emit('line.added', { shopId: id, ingredientId: STAPLES, present: false }, phase));
    },

    // -- actions ------------------------------------------------------------

    planRecipe(recipeId, servings) {
      const { id, phase } = currentShop(store.events);
      return record(me().emit('menu.selection',
        { recipeId, present: true, servings, plannedFor: id }, phase));
    },

    unplanRecipe(recipeId) {
      const { phase } = currentShop(store.events);
      return record(me().emit('menu.selection', { recipeId, present: false }, phase));
    },

    markCooked(recipeId, cooked = true) {
      const { phase } = currentShop(store.events);
      return record(me().emit('menu.cooked', { recipeId, cooked }, phase));
    },

    addWaitList(ingredientId, note = null) {
      const { phase } = currentShop(store.events);
      const id = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      return record(me().emit('waitlist.item', { itemId: id, ingredientId, note, present: true }, phase));
    },

    /** Something not in the ingredient list — "bin bags", "birthday candles". */
    addWaitListText(text, note = null) {
      const { phase } = currentShop(store.events);
      const id = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      return record(me().emit('waitlist.item', { itemId: id, ingredientId: null, text: text.trim(), note, present: true }, phase));
    },

    removeWaitList(itemId) {
      const { phase } = currentShop(store.events);
      return record(me().emit('waitlist.item', { itemId, present: false }, phase));
    },

    /** The pantry check — draft only (FR-LIST-3). A Wait List line is fulfilled. */
    suppressLine(ingredientId) {
      const { id, phase } = currentShop(store.events);
      const events = [me().emit('line.suppressed', { shopId: id, ingredientId, suppressed: true }, phase)];
      for (const item of this.waitList()) {
        if ((item.ingredientId ?? freeTextId(item.text)) !== ingredientId) continue;
        // "We already have it" settles the Wait List entry just as buying it
        // would; leaving it open makes it reappear on every future shop.
        events.push(me().emit('waitlist.item', { itemId: item.id, present: false }, phase));
      }
      return record(events);
    },

    addLine(ingredientId) {
      const { id, phase } = currentShop(store.events);
      return record(me().emit('line.added', { shopId: id, ingredientId, present: true }, phase));
    },

    setDone(ingredientId, done) {
      const { id } = currentShop(store.events);
      // Whose tick it is goes with it, so every phone can show the letter — also
      // one that never saw this phone on the roster, and after it has left.
      return record(me().emit('line.done',
        { shopId: id, ingredientId, done, ...(done && app.named ? { by: identity.nickname } : {}) }, 'open'));
    },

    /**
     * Who ticked each line in this shop, and the letter for each of them.
     * A line ticked by a phone nobody has named has a null in its list.
     * @returns {{ who: Map<ingredientId, (string|null)[]>, letter: Map<name, string> }}
     */
    ticks() {
      const { id } = currentShop(store.events);
      const prefix = `line:${id}:`;
      const onRoster = new Map(roster.filter((r) => r.nickname !== r.deviceId).map((r) => [r.deviceId, r.nickname]));
      if (app.named) onRoster.set(identity.id, identity.nickname);
      const who = new Map();
      for (const [key, reg] of store.state) {
        if (!key.startsWith(prefix) || !key.endsWith(':done') || reg.value !== true) continue;
        const names = new Map(reg.by.map((e) => [e.dev, e.payload.by ?? onRoster.get(e.dev) ?? null]));
        who.set(key.slice(prefix.length, -':done'.length), [...new Set(names.values())].sort());
      }
      return { who, letter: initialsFor([...onRoster.values(), ...[...who.values()].flat()]) };
    },

    /** Generate: carry-over transitions, then the proposal. Draft only (§5.7). */
    generateList() {
      const { id } = currentShop(store.events);
      const transitions = carryOverTransitions(store.events, id, me());
      if (transitions.length) record(transitions);
      return this.list();
    },

    /** "Start shopping" — one press locks the menu for everyone (§8.1). */
    lockShop() {
      const { id } = currentShop(store.events);
      return record(me().emit('shop.locked', { shopId: id, locked: true }, 'draft'));
    },

    /**
     * "Back to planning": the shop was started too soon (FR-SHOP-5). Only while
     * nothing is ticked, as far as this phone can find out.
     * @returns {{ error?: string }} why not, in words to show
     */
    async unlockShop() {
      await sync.tick().catch(() => {});
      if (drive && !(sync.status().ageMs < 5000)) {
        return { error: 'No signal, so this phone cannot tell whether anyone has ticked something. Try again when it is back.' };
      }
      const { id, phase } = currentShop(store.events);
      if (phase !== 'open') return {};                       // someone else has just done it
      if (anyTicked(store.events, id)) return { error: 'Something has been ticked, so the shop has started. Untick it first, or finish shopping.' };
      record(me().emit('shop.locked', { shopId: id, locked: false }, 'open'));
      return {};
    },

    /**
     * "Finish shopping" (FR-SHOP-4). Writes the trip record with it.
     * What was bought off the Wait List follows from it (openWaitList).
     * @returns the event, or null if someone else has finished it already —
     *   the shop after it has not been started, and is not to be finished too.
     */
    async closeShop() {
      const { id, phase } = currentShop(store.events);
      if (phase !== 'open') return null;
      // This week's menu. A meal cooked from last week's is still showing, but
      // it was counted then (FR-HIST-1).
      const chosen = [...selections(store.events).values()]
        .filter((s) => s.status !== COOKED || s.plannedFor === id).map((s) => s.recipeId);
      // What nobody got for a recipe goes on the Wait List, saying which recipe
      // wants it and how much. Added before the close, so a tick made in the
      // shop that arrives late still counts it as bought (openWaitList).
      const ticked = (lineId) => store.state.get(`line:${id}:${lineId}:done`)?.value === true;
      const waiting = this.waitList().filter((i) => i.needs);
      const missed = this.list().lines.filter((l) => !ticked(l.ingredientId)).flatMap((l) => {
        const needs = new Map();
        for (const { kind, recipeId, qty, size, misread } of l.sources) {
          if (kind !== 'recipe' && kind !== 'missed') continue;
          needs.set(recipeId, { recipeId, qty: (needs.get(recipeId)?.qty ?? 0) + qty,
            ...(size && { size }), ...(misread && { misread }) });
        }
        if (needs.size === 0) return [];
        const itemId = waiting.find((i) => i.ingredientId === l.ingredientId)?.id ?? `miss-${id}-${l.ingredientId}`;
        return [me().emit('waitlist.item',
          { itemId, ingredientId: l.ingredientId, present: true, needs: [...needs.values()] }, 'open')];
      });
      if (missed.length) record(missed);
      const ev = me().emit('shop.closed', {
        shopId: id, closed: true, nextShopId: nextShopId(id),
        selections: chosen, closedAt: new Date().toISOString(),
      }, 'open');
      record(ev);
      await presence.leave(id).catch(() => {});
      await sync.tick().catch(() => {});
      return ev;
    },

    /**
     * Lines in this shop ticked independently on more than one phone — someone
     * may have bought it twice. Informational, never a blocker. FR-SYNC-4.2.
     * @returns {Map<ingredientId, string[]>} who ticked it, by name where known
     */
    boughtTwice() {
      const { id } = currentShop(store.events);
      const prefix = `line:${id}:`;
      const names = new Map(roster.map((r) => [r.deviceId, r.nickname]));
      const out = new Map();
      for (const { key, devices } of doubleTicked(store.events)) {
        if (!key.startsWith(prefix)) continue;
        const by = new Map(store.state.get(key).by.map((e) => [e.dev, e.payload.by]));
        out.set(key.slice(prefix.length, -':done'.length),
          devices.map((d) => (d === identity.id ? 'you' : by.get(d) ?? names.get(d) ?? 'another phone')));
      }
      return out;
    },

    /** What still is not done, at the point the household believes it is. FR-SYNC-4.3. */
    outstanding() {
      const { id } = currentShop(store.events);
      return this.list().lines.filter((l) => !store.get(`line:${id}:${l.ingredientId}:done`));
    },

    // -- lifecycle ----------------------------------------------------------

    async joinShop({ silent = false } = {}) {
      const { id } = currentShop(store.events);
      await presence.join(id, { silent });
      roster = await presence.roster(id);
    },

    async refresh({ force = false } = {}) {
      // The recipe file is big and rarely changes. Ticks do not wait for it;
      // the screen redraws when it arrives.
      const book = recipes.refresh({ force });
      await sync.tick();
      if (force) await book;
      const { id, phase } = currentShop(store.events);
      if (phase === 'open') {
        if (presence.joined) await presence.beat(id, { syncStatus: sync.status() });
        roster = await presence.roster(id);
      }
      return sync.status();
    },

    /** Poll fast while shopping, lazily otherwise (§7.3). */
    start(onTick = () => {}) {
      let running = false;
      const run = async () => {
        if (running) { clearTimeout(timer); timer = setTimeout(loop, 400); return; }   // one at a time
        running = true;
        clearTimeout(timer);
        try { await app.refresh(); } catch { /* status() reports it */ }
        running = false;
        if (loop !== run) return;           // stopped meanwhile
        // A screen that fails to draw must not stop syncing: the next change
        // that arrives may be the one that lets it draw.
        try { onTick(); } catch (err) { console.error(err); }
        timer = setTimeout(loop, sync.intervalMs());
      };
      loop = run;
      loop();
    },

    /** Stop syncing. Settles when everything is saved and nothing is still being sent. */
    async stop() {
      clearTimeout(timer); timer = null; loop = null;
      await Promise.all([saved, sync.stop()]);
    },

    /** Name this phone; an empty name goes back to none. The others see it at the next check. */
    setNickname(name) {
      local.set('nickname', name.trim() || null);
      identity.nickname = name.trim() || identity.id;
    },

    setConfig(key, value) {
      local.set(key, value);
      config[key] = value;
    },

    /** Look (again) for the household folder, through a shortcut if need be. */
    async checkFolder({ refresh = true } = {}) {
      if (!drive) return app.folder;
      drive.forget();
      app.folder = { state: 'checking' };
      try {
        const d = await drive.describe(config.folder);
        app.folder = { state: d.found ? 'found' : 'missing', ...d };
      } catch (err) {
        app.folder = { state: 'error', error: err.message };
      }
      if (refresh) await app.refresh({ force: true }).catch(() => {});
      return app.folder;
    },

    /** Every folder of the household folder's name this account can see, to choose from. */
    folderCandidates() {
      return drive.candidates(config.folder);
    },

    /** Use this folder from now on, on this phone. The recipe book and list change with it, so reload. */
    chooseFolder(candidate) {
      const pins = local.get('folderPins', {});
      pins[`/${config.folder.split('/').filter(Boolean).join('/')}`] = { driveId: candidate.driveId, itemId: candidate.itemId };
      local.set('folderPins', pins);
      location.reload();
    },

    /** Start a household folder in this account's own OneDrive — only when asked. */
    async createFolder() {
      await drive.createFolder(config.folder);
      return app.checkFolder();
    },

    /** Send this device to Microsoft to sign in. Returns here afterwards. */
    async connect() {
      if (!config.clientId) throw new Error('Paste the Application (client) ID first.');
      local.set('storageMode', 'onedrive');
      await createAuth({ clientId: config.clientId }).signIn();
    },

    disconnect() {
      if (auth) auth.signOut();
      local.set('storageMode', 'local');
      config.storageMode = 'local';
    },

    /** Save a recipe from the editor to the recipe file. */
    saveRecipe(draft) {
      return app.changeRecipes((current) => applyDraft(current, draft));
    },

    /**
     * Any change to the recipe file — a recipe, the ingredient list, staples,
     * the shared switches. Guarded like every write to it (data/recipes.js).
     */
    async changeRecipes(change, opts) {
      try {
        return await recipes.update(change, opts);
      } catch (err) {
        return { error: `Could not save: ${err.message}. Nothing was changed — try again when you have signal.` };
      }
    },
  };

  return app;
}
