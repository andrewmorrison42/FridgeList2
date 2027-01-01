// Mount point and router. Wires the store to the screen so that a merge always
// reaches it — FR-SYNC-7, §11.1.

import { editorView, written, askBeforeLeaving } from './editor.js';
import { createApp } from './app.js';
import { takeTurn } from './turn.js';
import { local } from '../data/persist.js';
import { h, clear } from './dom.js';
import { look } from './look.js';
import { statusBar, closeReport } from './status.js';
import { planView, listView, waitListView, recipesView, recipeView } from './views.js';
import { connectView, newPhoneCard, codeIn } from './connect.js';
import {
  recipeToDraft, blankRow, rebaseDraft, moveItem, deleteRecipe, setFeature, setStaple, removeStaple, setIngredient,
} from '../core/recipes-format.js';
import { linesToCount, setCounted } from '../core/counted.js';
import { correctAll } from '../core/agreed.js';
import { parseImportPaste, draftFromImport, GRAB_RECIPE_BOOKMARKLET } from '../core/web-import.js';
import { recipeToText, recipeToHtml } from '../core/recipe-text.js';

const TABS = [
  ['list', 'List', listView],
  ['plan', 'Plan', planView],
  ['wait', 'Wait list', waitListView],
  ['recipes', 'Recipes', recipesView],
];
const VIEWS = { ...Object.fromEntries(TABS.map(([id, , view]) => [id, view])), settings: connectView };

/**
 * What the screen shows if it cannot draw. The message is the real one, so it
 * can be passed on; the buttons are the ways out that need no working screen.
 */
export function failure(err, app = null) {
  return h('main', { class: 'failure' },
    h('h1', {}, 'Something went wrong'),
    h('p', {}, 'The app hit an error drawing this screen. Nothing you have entered has been lost.'),
    h('pre', {}, String(err?.stack ?? err?.message ?? err).split('\n').slice(0, 4).join('\n')),
    app && h('p', { class: 'hint' }, `Version ${app.version}`),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onClick: () => location.reload() }, 'Reload'),
      h('button', {
        onClick: () => {
          // Back to working on this device alone; sign in again from Setup.
          try { localStorage.removeItem('fridgelist.auth'); localStorage.setItem('fridgelist.storageMode', '"local"'); } catch { /* ignore */ }
          location.replace(location.pathname + '#settings');
          location.reload();
        },
      }, 'Disconnect OneDrive'),
    ),
  );
}

/** What a tab shows once the app has been opened in another one (turn.js). */
const elsewhere = (useThisOne) => h('main', { class: 'failure' },
  h('h1', {}, 'Open in another tab'),
  h('p', {}, 'The Fridge List works in one tab at a time, so that no change gets lost. '
    + 'Everything you entered here is kept.'),
  h('div', { class: 'actions' }, h('button', { class: 'primary', onClick: useThisOne }, 'Use this one')));

/**
 * What is on the screen, kept across leaving the page and coming back — to sign
 * in, or to take over from another tab. Chiefly a half-written recipe.
 */
const SCREEN = 'fridgelist.screen';
let kept = false;                    // leaving on purpose, with the screen remembered
function keepScreen({ tab, recipe, draft, importing }) {
  kept = true;
  try { sessionStorage.setItem(SCREEN, JSON.stringify({ tab, recipe, importing, draft: draft && { ...draft, saving: false } })); } catch { /* private window */ }
}
function keptScreen() {
  kept = false;
  try {
    const kept = JSON.parse(sessionStorage.getItem(SCREEN) ?? '{}');
    sessionStorage.removeItem(SCREEN);
    return kept;
  } catch { return {}; }
}

/**
 * Put a recipe on the clipboard with its formatting, for an email or a
 * document, and as plain text for anywhere that cannot take formatting.
 */
async function copyRich(html, text) {
  try {
    if (html && navigator.clipboard?.write && typeof ClipboardItem === 'function') {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
      return true;
    }
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      // Older browsers: copy from a hidden box.
      const box = Object.assign(document.createElement('textarea'), { value: text });
      box.style.cssText = 'position:fixed;opacity:0';
      document.body.append(box);
      box.select();
      const ok = document.execCommand('copy');
      box.remove();
      return ok;
    } catch { return false; }
  }
}

/**
 * Several people tick at once, so the list redraws under everyone's thumbs.
 * Whatever is at the top of the screen now is put back exactly there after the
 * redraw: a section finished by someone else further up must not slide the
 * next line under a finger that is already on its way down.
 */
function holdPlace(root) {
  const head = root.querySelector('.status')?.getBoundingClientRect().bottom ?? 0;
  const keyOf = (el) => (el.dataset.line ? `[data-line="${CSS.escape(el.dataset.line)}"]` : `[data-dept="${CSS.escape(el.dataset.dept)}"]`);
  const held = [];
  // Rows and whole sections, never a sign: one stuck overhead is always in the
  // same place, whatever the list has done beneath it.
  for (const el of root.querySelectorAll('[data-line], [data-dept]')) {
    const box = el.getBoundingClientRect();
    if (box.top >= head - 1 && box.top < window.innerHeight) held.push([keyOf(el), box.top]);
    if (held.length > 20) break;
  }
  return held.length === 0 ? null : () => {
    for (const [key, top] of held) {
      const now = root.querySelector(key)?.getBoundingClientRect();
      if (now) { window.scrollBy(0, now.top - top); return; }
    }
  };
}

/**
 * A finished section folds away to its sign, but only where nobody is looking:
 * when the list is opened, or once the section is off the screen. Folding it in
 * view would move the list under the person who ticked the last thing in it.
 */
function foldFinished(app, root) {
  if (app.ui.tab !== 'list') return;
  if (!app.ui.autoFold) {                     // just opened: all of them
    const { who } = app.ticks();
    const togo = new Set(app.outstanding().map((l) => l.category));
    app.ui.autoFold = new Set(app.list().lines.filter((l) => who.has(l.ingredientId) && !togo.has(l.category)).map((l) => l.category));
    return;
  }
  const head = root.querySelector('.status')?.getBoundingClientRect().bottom ?? 0;
  for (const el of root.querySelectorAll('.dept')) {
    const box = el.getBoundingClientRect();
    const seen = box.bottom > head && box.top < window.innerHeight;
    if (!el.classList.contains('finished')) app.ui.autoFold.delete(el.dataset.dept);
    else if (!seen) app.ui.autoFold.add(el.dataset.dept);
  }
}

export async function mount(root, { storage } = {}) {
  look.apply();
  // Before anything is read: what this tab remembers must be what the last one
  // left, and only one may add to it.
  let app = null;
  let lost = false;
  const useThisOne = () => { if (app?.ui) keepScreen(app.ui); location.reload(); };
  await takeTurn({
    onLost: async () => {
      lost = true;
      clear(root).append(elsewhere(useThisOne));
      await app?.stop();
    },
  });
  // Coming back to this tab is choosing it.
  document.addEventListener('visibilitychange', () => { if (lost && document.visibilityState === 'visible') useThisOne(); });

  app = await createApp({ storage });
  app.ui = { tab: location.hash.slice(1) || 'list', search: '', confirmingClose: false, hideDone: local.get('hideDone', false), alone: local.get('alone', false), ...keptScreen() };

  const onAction = async (action, ...args) => {
    switch (action) {
      case 'tab':
        if (app.ui.draft) {
          if (!await mayLeave()) {
            if (location.hash.slice(1) !== app.ui.tab) history.replaceState(history.state, '', `#${app.ui.tab}`);
            break;
          }
          app.ui.draft = null;
        }
        // Leaving for another tab abandons the close confirmation. Otherwise
        // the confirmation shadows every screen and the only way out is to
        // answer it, which is not what tapping "Recipes" means.
        app.ui.confirmingClose = false;
        app.ui.backError = null;
        app.ui.flash = null;
        if (app.ui.tab !== args[0]) { app.ui.scrollTo = 0; app.ui.search = ''; app.ui.folds = {}; app.ui.autoFold = null; }
        // A tab closes an open recipe. Its step in the history becomes the
        // tab's, so Back does not land on the recipe again.
        if (history.state?.recipe || history.state?.edit) history.replaceState(null, '', `#${args[0]}`);
        else location.hash = args[0];
        app.ui.recipe = null; app.ui.tab = args[0];
        break;
      case 'openRecipe':
        showRecipe(args[0]);
        break;
      case 'closeRecipe':
        // The same road as the phone's Back button, which then does the rest.
        if (history.state?.recipe) { history.back(); return; }
        hideRecipe();
        break;
      case 'plan':
        app.planRecipe(args[0], args[1]);
        break;
      case 'shopMenu':   app.ui.shopMenu = args[0]; break;
      case 'moreIdeas':  app.ui.ideas = args[0]; break;
      case 'unplan':     app.unplanRecipe(args[0]); break;
      case 'cooked':     app.markCooked(args[0]); break;
      case 'addWait':    app.addWaitList(args[0]); app.ui.waitSearch = ''; break;
      case 'addWaitText': app.addWaitListText(args[0]); app.ui.waitSearch = ''; break;
      case 'removeWait': app.removeWaitList(args[0]); break;
      case 'suppress':   app.suppressLine(args[0]); break;
      case 'addLine':    app.addLine(args[0]); break;
      case 'startPlanning':
        app.startPlanning();
        if (app.ui.tab !== 'plan') await onAction('tab', 'plan'); else render();
        root.querySelector('.next-shop')?.scrollIntoView();
        return;
      case 'stopPlanning': app.stopPlanning(); break;
      case 'tick':
        app.setDone(args[0], args[1]);
        // Whoever is ticking is shopping, said or not: nobody's work is invisible.
        if (args[1] && !app.presence.joined) app.joinShop({ silent: true }).then(background, () => {});
        break;
      case 'fold':       app.ui.folds = { ...app.ui.folds, [args[0]]: args[1] }; break;
      case 'iAm':
        app.setNickname(args[0]);
        await app.joinShop().catch(() => {});        // no signal: they are named, and join at the next check
        break;
      case 'lock':
        app.ui.backError = null;
        app.generateList();                 // transitions first, then lock
        app.lockShop();
        app.ui.tab = 'list'; location.hash = 'list'; app.ui.scrollTo = 0;
        await app.joinShop({ silent: false }).catch(() => {});
        break;
      case 'unlock':
        app.ui.backError = (await app.unlockShop()).error ?? null;
        if (!app.ui.backError) { app.ui.tab = 'plan'; location.hash = 'plan'; app.ui.scrollTo = 0; }
        break;
      case 'join':       await app.joinShop().catch(() => {}); break;
      case 'close':
        // Two steps: here is what is outstanding, then yes, done anyway.
        if (!app.ui.confirmingClose) { app.ui.confirmingClose = true; app.ui.scrollTo = 0; break; }
        app.ui.confirmingClose = false;
        app.ui.scrollTo = 0;
        await app.closeShop();
        break;
      case 'cancelClose': app.ui.confirmingClose = false; break;
      case 'signIn':
        try { keepScreen(app.ui); await app.connect(); }
        catch (err) { keptScreen(); app.config.authError = err.message; }
        break;
      case 'useCode': {
        const code = app.config.clientId || codeIn(args[0]);
        if (!code) { app.ui.codeError = 'That is not the code. It is copied from Setup on a phone that is already connected.'; break; }
        app.ui.codeError = null;
        app.setConfig('clientId', code);
        return onAction('signIn');
      }
      case 'copyCode':
        app.ui.flash = (await copyRich(null, `Fridge List code: ${app.config.clientId}`))
          ? 'Copied. Paste it into a message to them.' : 'Could not reach the clipboard on this phone.';
        break;
      case 'alone':      app.ui.alone = true; local.set('alone', true); break;
      case 'signOut':    app.disconnect(); location.reload(); break;
      case 'syncNow':    await app.refresh({ force: true }); break;
      case 'recipesFile':
        // A different file is a different recipe book: start again on it.
        app.setConfig('recipesFile', (app.ui.recipesFile ?? app.config.recipesFile ?? '').trim());
        location.reload();
        return;
      case 'recipesCheck':  await app.recipes.refresh({ force: true }); break;
      case 'folderCheck':   await app.checkFolder(); break;
      case 'folderList':
        app.ui.folderList = { loading: true };
        render();
        try { app.ui.folderList = { items: await app.folderCandidates() }; }
        catch (err) { app.ui.folderList = { error: err.message }; }
        break;
      case 'folderChoose':
        if (!confirm(`Use the FridgeList made by ${args[0].owner ?? 'that account'} on this phone? `
          + 'Its recipes and shopping list replace what this phone shows now.')) break;
        app.chooseFolder(args[0]);
        return;
      case 'folderCreate':
        if (!confirm(`Make a new, empty ${app.config.folder} folder in this account's OneDrive?\n\n`
          + 'Only do this if nobody has shared the household folder with you — otherwise this phone will have a list of its own that no one else sees.')) break;
        try { await app.createFolder(); } catch (err) { app.folder = { state: 'error', error: err.message }; }
        break;
      case 'recipesCreate':
        try { await app.recipes.createFromSeed(); }
        catch (err) { app.ui.recipesError = err.message; }
        break;

      // -- the recipe editor (editor.js) --
      case 'editRecipe':  openEditor(recipeToDraft(app.recipes.raw, args[0])); break;
      case 'newRecipe':
        openEditor(recipeToDraft(app.recipes.raw, null));
        app.ui.draft.rows.push(blankRow(app.ui.draft));
        app.ui.focus = '.editor .field input';
        break;
      case 'draftCancel': if (await mayLeave() === 'drop') closeEditor(); break;
      case 'draftAddRow':
        app.ui.draft.rows.push(blankRow(app.ui.draft));
        app.ui.focus = '.ing-rows > :last-child .ing-name';   // ready to type into
        break;
      case 'draftAddHeading':
        app.ui.draft.rows.push({ heading: '' });
        app.ui.focus = '.ing-rows > :last-child .heading-name';
        break;
      case 'draftRemoveRow': app.ui.draft.rows.splice(args[0], 1); break;
      case 'draftMove':  moveItem(app.ui.draft, args[0], args[1]); break;
      case 'draftPick':  app.ui.draft.rows[args[0]].name = args[1]; break;
      case 'draftDelete': {
        const d = app.ui.draft;
        const name = d.name.trim() || 'this recipe';
        const planned = app.selections.has(d.id);
        if (!confirm(`Delete “${name}”? ${planned ? 'It is on this week\'s menu. ' : ''}This cannot be undone from the app.`)) break;
        d.saving = true; render();
        const out = await app.changeRecipes((current) => deleteRecipe(current, d.id));
        d.saving = false;
        if (out.error) { d.error = out.error; break; }
        app.ui.draft = null;
        if (app.ui.recipe) return onAction('closeRecipe');
        break;
      }

      // -- recipes: copy, share, keep awake, import --
      case 'copyRecipe': {
        const r = app.recipes.raw.recipes.find((x) => x.id === args[0]);
        app.ui.flash = (await copyRich(recipeToHtml(app.recipes.raw, r), recipeToText(app.recipes.raw, r)))
          ? 'Copied — paste it into an email or a message.' : 'Could not reach the clipboard on this device.';
        break;
      }
      case 'shareRecipe': {
        const r = app.recipes.raw.recipes.find((x) => x.id === args[0]);
        try { await navigator.share({ title: r.name, text: recipeToText(app.recipes.raw, r) }); } catch { /* dismissed */ }
        return;
      }
      case 'keepAwake':  app.wake.wanted = args[0]; break;
      case 'dark':       look.dark = args[0]; break;
      case 'importOpen': app.ui.importing = { text: '' }; app.ui.scrollTo = 0; app.ui.flash = null; break;
      case 'importCancel': app.ui.importing = null; app.ui.flash = null; break;
      case 'importPaste':
        try { app.ui.importing.text = await navigator.clipboard.readText(); }
        catch { app.ui.importing.error = 'Could not read the clipboard — paste into the box instead.'; }
        break;
      case 'importParse': {
        const im = app.ui.importing;
        const parsed = parseImportPaste(im.text);
        if (!parsed) { im.error = 'Paste the recipe into the box first.'; break; }
        const draft = draftFromImport(app.recipes.raw, parsed);
        if (parsed.weak) {
          draft.error = 'Could not find "Ingredients" and "Method" headings in that text, so only the name was picked up. '
            + 'Fill in the rest, or go back and try the Grab Recipe bookmark.';
        }
        app.ui.importing = null;
        openEditor(draft, { unsaved: true });
        break;
      }
      case 'copyGrabCode':
        app.ui.flash = (await copyRich(null, GRAB_RECIPE_BOOKMARKLET))
          ? 'Copied. Now make a bookmark and paste this as its address.' : 'Could not reach the clipboard on this device.';
        break;
      // Each screen carries its own paper version (.on-paper), so the browser's
      // own Print, from the share menu, gives the same page as this.
      case 'print':      window.print(); return;
      case 'hideDone':   app.ui.hideDone = args[0]; local.set('hideDone', args[0]); break;

      // -- Setup: the household's switches, staples, the ingredient list --
      case 'feature':       await settingsChange((src) => setFeature(src, args[0], args[1])); break;
      case 'stapleSet':     await settingsChange((src) => setStaple(src, args[0], args[1])); break;
      case 'stapleRemove':  await settingsChange((src) => removeStaple(src, args[0])); break;
      case 'stapleAdd': {
        const add = app.ui.stapleAdd;
        if (!add.name.trim()) break;
        if (await settingsChange((src) => setStaple(src, add.name, add.qty))) app.ui.stapleAdd = { name: '', qty: '' };
        break;
      }
      case 'ingredientSet': {
        const [name, fields] = args;
        const lines = fields.shoppingUnit === 'qty' ? linesToCount(app.recipes.raw, name) : [];
        if (lines.length) {
          // Its amounts are millilitres or grams: ask for numbers first.
          app.ui.counting = { name, lines, counts: Object.fromEntries(lines.map((l) => [l.key, String(l.suggest)])), error: null, busy: false };
          break;
        }
        if (app.ui.counting?.name === name && fields.shoppingUnit) app.ui.counting = null;
        await settingsChange((src) => setIngredient(src, name, fields));
        break;
      }
      case 'countingCancel': app.ui.counting = null; break;
      case 'countingSave': {
        const c = app.ui.counting;
        c.busy = true; c.error = null; render();
        const out = await app.changeRecipes((src) => setCounted(src, c.name, c.counts));
        c.busy = false;
        if (out.error) c.error = out.error; else app.ui.counting = null;
        break;
      }
      // The amounts that ask for far too many, after a dated copy (Setup).
      case 'correct': {
        const fix = app.ui.fix;
        if (fix.busy || app.shop.phase === 'open') break;
        fix.busy = true; fix.error = null; fix.out = null; render();
        const out = await app.changeRecipes((src) => correctAll(src, [...fix.chosen]), { backup: true });
        fix.busy = false;
        if (out.error) { fix.error = out.error; break; }
        fix.chosen.clear();
        if (out.changed > 0) fix.out = { ...out, where: `${app.recipes.path.split('/').slice(0, -1).filter(Boolean).join('/')}/${out.backup}` };
        break;
      }
      case 'draftReopen': app.ui.draft = recipeToDraft(app.recipes.raw, app.ui.draft.id); break;
      case 'draftOverride':
        app.ui.draft = rebaseDraft(app.ui.draft, app.recipes.raw);
        return onAction('draftSave');
      case 'draftSave': {
        const d = app.ui.draft;
        d.saving = true; d.error = null; d.conflict = false;
        render();
        const out = await app.saveRecipe(d);
        d.saving = false;
        if (out.conflict) d.conflict = true;
        else if (out.error) d.error = out.error;
        else { showRecipe(out.recipeId); app.ui.draft = null; }
        app.ui.scrollTo = 0;
        break;
      }
    }
    render();
  };

  /** Put a recipe over the tab that is showing, remembering the place under it. */
  function showRecipe(id) {
    if (!app.ui.recipe && !app.ui.draft) app.ui.under = window.scrollY;
    if (history.state?.recipe || history.state?.edit) history.replaceState({ recipe: id }, '');
    else history.pushState({ recipe: id }, '');
    app.ui.recipe = id;
    app.ui.flash = null;
    app.ui.scrollTo = 0;
  }
  function hideRecipe() {
    app.ui.recipe = app.ui.flash = null;
    app.ui.scrollTo = app.ui.under ?? 0;
  }

  // The editor takes the place of the recipe under it in the history, or a step
  // of its own when there is none. So Back from it is Cancel.
  function openEditor(draft, { unsaved = false } = {}) {
    if (!app.ui.recipe) app.ui.under = window.scrollY;
    const state = { ...(app.ui.recipe && { recipe: app.ui.recipe }), edit: true };
    if (history.state?.recipe) history.replaceState(state, ''); else history.pushState(state, '');
    app.ui.draft = draft;
    if (unsaved) draft.asOpened = '';
    app.ui.scrollTo = 0;
  }
  function closeEditor() {
    app.ui.draft = null;
    app.ui.scrollTo = app.ui.recipe ? 0 : app.ui.under ?? 0;
    if (!history.state?.edit) return;
    if (app.ui.recipe) history.replaceState({ recipe: app.ui.recipe }, ''); else history.back();
  }
  const unsaved = () => !!app.ui.draft && app.ui.draft.asOpened !== undefined && written(app.ui.draft) !== app.ui.draft.asOpened;
  /** Asks, if there is something to lose: 'drop' to leave it, 'saved' if it has been saved, or false to stay. */
  let asking = false;
  async function mayLeave() {
    if (!unsaved()) return 'drop';
    if (asking) return false;
    asking = true;
    const answer = await askBeforeLeaving(app.ui.draft.name);
    asking = false;
    if (answer !== 'save') return answer === 'drop' && 'drop';
    await onAction('draftSave');
    return !app.ui.draft && 'saved';           // refused: what is wrong is on the screen
  }

  /** A change to the shared settings or ingredient list. Returns whether it saved. */
  async function settingsChange(change) {
    const out = await app.changeRecipes(change);
    app.ui.settingsError = out.error ?? null;
    return !out.error;
  }

  // Every render rebuilds the screen. So nothing may render while someone is
  // typing: a rebuilt box loses the half-built word a phone keyboard is
  // composing. Searches therefore redraw only their results (views.js), the
  // editor writes into its draft without rendering, and background redraws
  // wait (below). Scroll stays where it was, unless the render is a move to
  // a different screen, which starts at the top — or back where the person
  // left the list.
  const FIELDS = 'input:not([type=checkbox]), textarea, select';
  const typingIn = () => {
    const a = document.activeElement;
    return a && root.contains(a) && a.matches(FIELDS) ? a : null;
  };

  function render() {
    if (lost) return;                      // another tab has the app now
    // The shop has been started, or finished, perhaps on another phone. What
    // was being answered here no longer applies, and the list is a different
    // list: read it from its top, where it asks who is shopping.
    const { id, phase } = app.shop;
    const now = `${id} ${phase}`;
    if (app.ui.shopDrawn && app.ui.shopDrawn !== now) {
      if (app.ui.confirmingClose || app.ui.tab === 'list') app.ui.scrollTo = 0;
      app.ui.confirmingClose = false;
      app.ui.backError = null;
    }
    app.ui.shopDrawn = now;
    const moving = app.ui.scrollTo !== null && app.ui.scrollTo !== undefined;
    const scroll = app.ui.scrollTo ?? window.scrollY;
    // At the very top there is no place to hold. Holding one anyway slid a
    // phone just opened down past whatever arrived above the first line.
    const place = !moving && window.scrollY > 0 ? holdPlace(root) : null;
    foldFinished(app, root);
    app.ui.scrollTo = null;
    try {
      draw();
    } catch (err) {
      // Never a blank screen: say what broke, and leave a way out.
      console.error(err);
      clear(root).append(failure(err, app));
    }
    // Reading or writing a recipe, the header scrolls away: the room is the recipe's.
    const reading = !!root.querySelector('.recipe-bar');
    root.classList.toggle('reading', reading);
    document.documentElement.style.setProperty('--head', `${reading ? 0 : root.querySelector('.status')?.offsetHeight ?? 0}px`);
    // Drawing settles the units, so what counts as written starts from here.
    if (app.ui.draft && app.ui.draft.asOpened === undefined) app.ui.draft.asOpened = written(app.ui.draft);
    window.scrollTo(0, scroll);
    place?.();
    // A recipe on screen (being read or edited), or a shop under way.
    app.wake.apply(!!app.ui.recipe
      || !!app.ui.draft
      || (app.ui.tab === 'list' && app.shop.phase === 'open'));
    if (app.ui.focus) {
      root.querySelector(app.ui.focus)?.focus();
      app.ui.focus = null;
    }
  }

  function draw() {
    const tabView = VIEWS[app.ui.tab] ?? listView;
    const open = app.ui.recipe && app.library.recipes.get(app.ui.recipe);
    const view = !open ? tabView
      : app.ui.draft?.id === open.id ? editorView
      : (a, on) => recipeView(a, open, on);
    clear(root).append(
      statusBar(app, { onAction }),
      app.ui.confirmingClose
        ? h('main', {}, closeReport(app),
            h('div', { class: 'actions' },
              h('button', { class: 'primary', onClick: () => onAction('close') }, app.outstanding().length > 0 ? 'Finish anyway' : 'Finish shopping'),
              h('button', { onClick: () => onAction('cancelClose') }, 'Keep shopping')))
        : h('main', {}, !open && ['list', 'plan', 'wait'].includes(app.ui.tab) && newPhoneCard(app, { onAction }), view(app, { onAction })),
      h('nav', {}, TABS.map(([id, label]) => h('button', {
        class: app.ui.tab === id ? 'on' : '', 'aria-current': app.ui.tab === id ? 'page' : null, onClick: () => onAction('tab', id),
      }, label))),
    );
  }

  // Any change merged into local state re-renders. No view reads state once at
  // mount, and there is no pull-to-refresh: a device holding current data that
  // shows stale data is, to the person holding it, one that never received the
  // change. FR-SYNC-7.
  //
  // The exception is someone in the middle of something. A background redraw
  // waits while:
  //  - a box has focus: it would take the box, and the keyboard, from under them;
  //  - the recipe editor is open: it holds no shared state to go stale;
  //  - a finger is down, or the page is still scrolling: a redraw that moves
  //    the list under a tap puts the tick on the wrong line, and one during a
  //    fling stops it dead.
  // It happens as soon as they stop, so nothing is held back for long.
  let owed = false;
  let busyUntil = 0;
  let fingers = 0;
  let downAt = 0;
  const QUIET_MS = 450;
  // A lost pointerup must not hold redraws back for ever: a finger "down" for
  // more than a few seconds is treated as lifted.
  const busy = () => (fingers > 0 && Date.now() - downAt < 5000) || Date.now() < busyUntil;
  const background = () => {
    if (app.ui.draft || typingIn() || busy()) { owed = true; return; }
    owed = false;
    render();
  };
  const settle = () => { if (owed) setTimeout(background, 0); };
  const quiet = () => { busyUntil = Date.now() + QUIET_MS; setTimeout(settle, QUIET_MS + 10); };
  root.addEventListener('focusout', (e) => {
    // Moving from one field to the next is still typing.
    if (!(e.relatedTarget && root.contains(e.relatedTarget) && e.relatedTarget.matches(FIELDS))) settle();
  });
  window.addEventListener('pointerdown', () => { fingers++; downAt = Date.now(); setTimeout(settle, 5010); }, { passive: true });
  const lift = () => { fingers = Math.max(0, fingers - 1); quiet(); };
  window.addEventListener('pointerup', lift, { passive: true });
  window.addEventListener('pointercancel', lift, { passive: true });
  window.addEventListener('scroll', quiet, { passive: true });
  app.store.subscribe(background);
  app.recipes.subscribe(background);
  if (lost) { await app.stop(); return app; }
  app.start(background);
  render();
  // Which folder this account reaches — its own, or someone's through a
  // shortcut — shown in Setup, and the reason if none.
  app.checkFolder({ refresh: false }).then(background, () => {});

  /**
   * Opening the app, or coming back to it, is when to renew the sign-in: before
   * a shop or an edit, and with nothing to interrupt. Not while a shop is on,
   * not over anything they are reading or writing, and not once they have
   * touched the screen.
   */
  let renewing = false;
  async function renewSignIn() {
    const { auth } = app;
    const idle = () => document.visibilityState === 'visible' && app.shop.phase !== 'open' && !lost
      && !app.ui.draft && !app.ui.recipe && !app.ui.importing && !app.ui.search && !typingIn();
    if (renewing || !auth?.renewalDue || navigator.onLine === false || !idle()) return;
    renewing = true;
    let touched = false;
    const touch = () => { touched = true; };
    const since = Date.now();
    window.addEventListener('pointerdown', touch, { passive: true });
    window.addEventListener('keydown', touch);
    try {
      if (await auth.reachable() && !touched && idle() && Date.now() - since < 5000) {
        keepScreen(app.ui);
        await auth.renew();
      }
    } catch { keptScreen(); }                 // as it was; the button is still there
    finally {
      renewing = false;
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
    }
  }
  renewSignIn();
  document.addEventListener('visibilitychange', renewSignIn);

  // The Back button, with a recipe open: close it. (The cross comes here too.)
  history.scrollRestoration = 'manual';
  window.addEventListener('popstate', async (e) => {
    const to = e.state ?? {};
    if (app.ui.draft && !to.edit) {
      // Out of the editor. Back to the recipe if there is one under it, and
      // nowhere at all until they have said what to do with what they wrote.
      const { recipe } = app.ui;
      const ask = unsaved();
      if (recipe || ask) history.pushState({ ...(recipe && { recipe }), ...(ask && { edit: true }) }, '');
      if (!ask) { app.ui.draft = null; app.ui.scrollTo = recipe ? 0 : app.ui.under ?? 0; } else if (await mayLeave() === 'drop') closeEditor();
      render();
      return;
    }
    if (to.edit && !app.ui.draft) history.replaceState(to.recipe ? { recipe: to.recipe } : null, '');
    const id = to.recipe ?? null;
    if (id === (app.ui.recipe ?? null)) return;
    if (id) { app.ui.recipe = id; app.ui.scrollTo = 0; } else hideRecipe();
    render();
  });
  // Closing the page, or going to another: the browser asks.
  window.addEventListener('beforeunload', (e) => { if (!kept && unsaved()) e.preventDefault(); });
  // The Back button. Tapping a tab changes the address too, and is done already.
  window.addEventListener('hashchange', () => {
    const tab = location.hash.slice(1) || 'list';
    if (tab !== app.ui.tab) onAction('tab', tab);
  });
  return app;
}
