// The Settings screen: connect this device to the household's OneDrive folder,
// and name the device so the reconcile report can say who ticked what.
//
// Everything here is per-device and never shared: the client id, the sign-in,
// the nickname. The household's data is in the folder; this screen only decides
// how this phone reaches it. §3.3, §5.2.

import { h } from './dom.js';
import { pageSign, sectionChip } from './sign.js';
import { look } from './look.js';
import { recipesPath } from './app.js';
import { planCorrections, correctionText, linesIn } from '../core/counted.js';
import { planAgreed } from '../core/agreed.js';
import { staplesOf, featureOn, needsAttention, CATEGORIES, aislesFor, SHOPPING_UNITS } from '../core/recipes-format.js';

export function connectView(app, { onAction }) {
  const cfg = app.config;
  const status = app.sync.status();

  return h('section', {},
    pageSign('Setup'),
    versionLine(app),

    h('h2', {}, 'This phone'),
    h('label', { class: 'field' },
      h('span', {}, 'Whose phone is it?'),
      h('input', {
        // Unnamed, the device goes by its random id; that is not something
        // to type after, so the box starts empty.
        type: 'text', value: app.identity.nickname === app.identity.id ? '' : app.identity.nickname,
        placeholder: 'Your name', autocomplete: 'off',
        onInput: (e) => app.setNickname(e.target.value),
      }),
    ),
    h('p', { class: 'hint' },
      'The first letter goes on everything ticked with this phone, so the others can see who has what.'),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: look.dark, onChange: (e) => onAction('dark', e.target.checked) }),
      'Dark colours'),
    app.wake.supported
      ? h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: app.wake.wanted, onChange: (e) => onAction('keepAwake', e.target.checked) }),
          'Keep the screen on while a recipe is open')
      : h('p', { class: 'hint' }, 'This browser cannot keep the screen on while a recipe is open.'),

    h('h2', {}, 'Storage'),
    cfg.storageMode === 'onedrive' && app.auth?.connected
      ? h('div', {},
          folderStatus(app, { onAction }),
          app.folder.state === 'found' && h('p', { class: 'hint' },
            status.lastPullAt ? `Last synced ${Math.round((Date.now() - status.lastPullAt) / 1000)}s ago.` : 'Not synced yet.'),
          h('div', { class: 'actions' },
            h('button', { onClick: () => onAction('syncNow') }, 'Sync now'),
            h('button', { onClick: () => onAction('signOut') }, 'Disconnect'),
          ),
          h('div', { class: 'actions' }, h('button', { onClick: () => onAction('copyCode') }, 'Copy the code for another phone')),
          h('p', { class: 'hint' }, 'Send it to them. They paste it where a new phone asks for it, then sign in with their own Microsoft account.'),
          app.ui.tab === 'settings' && app.ui.flash && h('p', { class: 'ok', role: 'status' }, app.ui.flash),
        )
      : h('div', {},
          h('p', { class: 'hint' },
            'This device is working on its own. Connect it to the household folder ',
            'so everyone sees the same list.'),
          h('label', { class: 'field' },
            h('span', {}, 'Application (client) ID'),
            h('input', {
              type: 'text', value: cfg.clientId ?? '', placeholder: '00000000-0000-0000-0000-000000000000',
              autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
              onInput: (e) => app.setConfig('clientId', e.target.value.trim()),
            }),
          ),
          h('p', { class: 'hint' },
            'From the Azure app registration — the same id on every device in the house. ',
            'See README.md for the five-minute setup.'),
          h('label', { class: 'field' },
            h('span', {}, 'Folder'),
            h('input', {
              type: 'text', value: cfg.folder, placeholder: '/FridgeList',
              autocomplete: 'off', autocapitalize: 'off',
              onInput: (e) => app.setConfig('folder', e.target.value.trim()),
            }),
          ),
          h('div', { class: 'actions' },
            h('button', { class: 'primary', onClick: () => onAction('signIn') }, 'Connect to OneDrive'),
          ),
          cfg.authError && h('p', { class: 'warn-text' }, cfg.authError),
        ),

    h('h2', {}, 'Recipes'),
    recipesSection(app, { onAction }),
    correctionsSection(app, { onAction }),

    app.recipes.raw && [
      h('h2', {}, 'Shopping list'),
      sharedSwitches(app, { onAction }),
      staplesSection(app, { onAction }),
      ingredientsSection(app, { onAction }),
    ],

    h('h2', {}, 'About'),
    h('p', { class: 'hint' },
      'Your data lives on this device and in your OneDrive folder. It never passes ',
      'through the site that serves this app. Every device holds the whole history, ',
      'so if OneDrive ever went away nothing would be lost.'),
  );
}

/**
 * Which recipe file this device uses. Per device, like the folder: each app can
 * point at the file it wants, and pointing this one at the earlier app's
 * recipes-data.json is what lets the two share one recipe book.
 */
function recipesSection(app, { onAction }) {
  const rs = app.recipes.status();
  const ago = rs.checkedAt ? `checked ${Math.round((Date.now() - rs.checkedAt) / 1000)}s ago` : 'not checked yet';

  return h('div', {},
    rs.mode === 'local'
      ? h('p', { class: 'hint' },
          `${rs.recipes} recipes, kept on this device only, started from the app's starter recipes. `,
          'Once connected to OneDrive, the recipes come from the file below instead.')
      : rs.state === 'ok' ? h('p', { class: 'ok' }, `${rs.recipes} recipes from ${rs.path}, ${ago}`)
      : rs.state === 'loading' ? h('p', { class: 'hint' }, `Checking ${rs.path}…`)
      : rs.state === 'error' && /No ".*" folder/.test(rs.error ?? '')
        ? h('p', { class: 'warn-text' }, 'The recipes are in the household folder, which this account cannot see yet — see Storage above.')
      : rs.state === 'missing' && app.folder.shared ? h('div', {},
          // A household folder shared with you that has no recipe book is
          // not one to start afresh: it is more likely the wrong folder, or a
          // file someone moved. Starting one here would hand the whole family
          // the starter recipes.
          h('p', { class: 'warn-text' }, `The shared folder has no file at ${rs.path}.`),
          h('p', { class: 'hint' }, 'Check the path below, or check with whoever owns the folder. ',
            'A new recipe book can only be started in a folder of your own.'))
      : rs.state === 'missing' ? h('div', {},
          h('p', { class: 'warn-text' }, `There is no file at ${rs.path}.`),
          h('p', { class: 'hint' }, 'Check the path below, or start a new recipe book there from the starter recipes. ',
            'Starting one never replaces a file that is already there.'),
          h('div', { class: 'actions' },
            h('button', { onClick: () => onAction('recipesCreate') }, 'Start it from the starter recipes')),
        )
      : h('p', { class: 'warn-text' },
          `Couldn't read ${rs.path}: ${rs.error}. Showing the copy saved on this device (${rs.recipes} recipes).`),
    app.ui.recipesError && h('p', { class: 'warn-text' }, app.ui.recipesError),

    h('label', { class: 'field' },
      h('span', {}, 'Recipe file'),
      h('input', {
        type: 'text', value: app.ui.recipesFile ?? app.config.recipesFile ?? '',
        placeholder: recipesPath({ ...app.config, recipesFile: '' }),
        autocomplete: 'off', autocapitalize: 'off',
        onInput: (e) => { app.ui.recipesFile = e.target.value; },
      }),
    ),
    h('div', { class: 'actions' },
      h('button', { onClick: () => onAction('recipesFile') }, 'Use this recipe file')),
    h('p', { class: 'hint' },
      'A path in the OneDrive, e.g. /FridgeList/recipes-data.json — the file the earlier ',
      'Fridge List app uses, so both share one recipe book. Leave empty for recipes-data.json in the folder above.'),
    rs.mode === 'file' && h('div', { class: 'actions' },
      h('button', { onClick: () => onAction('recipesCheck') }, 'Check for changes now')),
  );
}

let planned = { from: null, plan: null };
const planOf = (raw) => (planned.from === raw ? planned : (planned = { from: raw, plan: { ...planCorrections(raw), decided: planAgreed(raw).made } })).plan;

/** [[recipe, what changes in it]], in the order of the alphabet. */
function byRecipe(entries) {
  const out = new Map();
  for (const e of entries) out.set(e.id, [e.recipe, [...(out.get(e.id)?.[1] ?? []), e.text]]);
  return [...out.values()].sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * Amounts in the recipe file that ask for far too many, and the button that
 * corrects them. Only for a file in OneDrive, because a dated copy is saved
 * beside it first. Gone once there is nothing left to correct or decide.
 */
function correctionsSection(app, { onAction }) {
  if (!app.recipes.raw || app.recipes.mode !== 'file') return null;
  const { wiki, ready, reword, rice, serves, decide, found, decided } = planOf(app.recipes.raw);
  const agreed = [...wiki, ...ready, ...reword, ...rice, ...serves];
  const fix = app.ui.fix ?? (app.ui.fix = { chosen: new Set(), out: null, error: null, busy: false });
  const asked = [...decide, ...found];
  if (!agreed.length && !asked.length && !decided.length && !fix.out) return null;
  const shopping = app.shop.phase === 'open';
  const total = () => linesIn([...agreed, ...asked.filter((e) => fix.chosen.has(e.key))]) + decided.length;
  const label = () => (fix.busy ? 'Saving…' : total() === 0 ? 'Tick any that are right' : `Save a copy, then correct ${total()}`);
  const button = h('button', { class: 'primary', disabled: fix.busy || shopping || total() === 0, onClick: () => onAction('correct') }, label());
  const choice = (e) => h('li', {}, h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: fix.chosen.has(e.key), disabled: fix.busy, onChange: (ev) => {
      if (ev.target.checked) fix.chosen.add(e.key); else fix.chosen.delete(e.key);
      button.textContent = label(); button.disabled = shopping || total() === 0;
    } }),
    h('span', {}, `${e.recipe}: ${e.name} ${correctionText(e)}`, h('small', {}, e.why ?? 'Not on the agreed list, but wrong in the same way.'))));

  return h('div', { class: 'corrections' },
    fix.out && h('p', { class: 'ok', role: 'status' },
      `${fix.out.changed} ${fix.out.changed === 1 ? 'change' : 'changes'} made. The recipe file as it was is saved in ${fix.out.where}.`),
    fix.out?.skipped.length > 0 && h('div', {},
      h('p', { class: 'hint' }, `${fix.out.skipped.length} left alone, because they have changed since the list was made:`),
      h('ul', {}, fix.out.skipped.map((s) => h('li', {}, `${s.recipe}: ${s.name}, ${s.why}`)))),
    fix.error && h('p', { class: 'warn-text', role: 'alert' }, fix.error),
    wiki.length > 0 && h('p', { class: 'hint' }, `${wiki.length} ${wiki.length === 1 ? 'line goes' : 'lines go'} to what the recipe wiki says, such as dried thyme where the list asks for fresh.`),
    ready.length > 0 && h('p', { class: 'warn-text' }, `${ready.length} amounts in the recipes ask for far too many, such as 20 lemons where the recipe uses 1 TBsp.`),
    reword.length > 0 && h('p', { class: 'hint' }, `${reword.length} ${reword.length === 1 ? 'note gives' : 'notes give'} a measure without saying it is what to use: “1 TBsp” becomes “use 1 TBsp”.`),
    rice.length > 0 && h('p', { class: 'hint' }, `${rice.length} rice amounts go from grams to cups, at 200 g of uncooked rice to a cup.`),
    serves.length > 0 && h('p', { class: 'hint' }, `${serves.length === 1 ? 'One recipe changes how many it serves' : `${serves.length} recipes change how many they serve`}, to match the recipe wiki.`),
    agreed.length > 0 && [
      h('details', {},
        h('summary', {}, `See all ${agreed.length}`),
        h('ul', {}, agreed.map((e) => h('li', {}, `${e.recipe}: ${e.name} ${correctionText(e)}`)))),
    ],
    decided.length > 0 && [
      h('p', { class: 'hint' }, `${decided.length} changes the household decided on after comparing the recipes with the recipe wiki and the old database.`),
      h('details', {},
        h('summary', {}, `See all ${decided.length}, recipe by recipe`),
        h('ul', {}, byRecipe(decided).map(([name, texts]) => h('li', {}, h('strong', {}, name), h('ul', {}, texts.map((t) => h('li', {}, t[0].toUpperCase() + t.slice(1)))))))),
    ],
    asked.length > 0 && [
      h('p', {}, h('strong', {}, `${asked.length} for you to decide.`), ' Tick any that are right. The rest stay as they are.'),
      h('ul', { class: 'decide' }, asked.map(choice)),
    ],
    (agreed.length > 0 || asked.length > 0 || decided.length > 0) && [
      h('p', { class: 'hint' }, shopping
        ? 'Someone is shopping. This can wait until the shop is finished, so the list does not change under them.'
        : 'This first saves a dated copy of the recipe file in a “backup” folder beside it. If that cannot be done, nothing is changed.'),
      // It writes the whole file from the copy it has open, retrying past the
      // check that would stop it: these would come straight back.
      !shopping && h('p', { class: 'hint' }, 'Close the earlier Fridge List app on every phone first, and open it again afterwards. '
        + 'One left open can write its old copy of the recipes back over these.'),
      h('div', { class: 'actions' }, button),
    ],
  );
}

/**
 * Which version is running, first thing on the screen, so a glance tells
 * whether this device has the latest. It comes from src/version.js, loaded
 * with the rest of the code, so it is the version actually running.
 */
function versionLine(app) {
  const released = app.released
    ? new Date(`${app.released}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  return h('p', { class: 'version' }, `Version ${app.version}`, released && `, ${released}`);
}

/**
 * The household's switches. They live in the recipe file, so they apply on
 * every phone — and in the earlier app too, which reads the same settings.
 */
function sharedSwitches(app, { onAction }) {
  const raw = app.recipes.raw;
  const sw = (key, label, hint) => h('div', {},
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: featureOn(raw, key), onChange: (e) => onAction('feature', key, e.target.checked) }),
      label),
    h('p', { class: 'hint' }, hint));
  return h('div', {},
    app.ui.settingsError && h('p', { class: 'warn-text' }, app.ui.settingsError),
    sw('staples', 'Add staples to every list', 'The staples below go on every shopping list, in the amounts set here.'),
    sw('pantryAtHome', 'Pantry items start as "at home"',
      'Anything a recipe needs from the Pantry section starts under "At home already" on the list, one tap from the buy list. '
      + 'Wait List items and staples always stay on the buy list.'),
    h('p', { class: 'hint' }, 'These apply to every phone, and to the earlier Fridge List app.'),
  );
}

/** Staples: bought every week, whatever is planned. */
function staplesSection(app, { onAction }) {
  const raw = app.recipes.raw;
  const staples = staplesOf(raw);
  const add = app.ui.stapleAdd ?? (app.ui.stapleAdd = { name: '', qty: '' });
  const unitWord = (u) => (!u || u === 'qty' ? 'each' : u);
  const categoryOf = new Map((raw.ingredients ?? []).map((i) => [String(i.name).toLowerCase(), i.shoppingCategory]));
  return h('details', { class: 'setup-block', open: app.ui.openBlock === 'staples' || null,
    onToggle: (e) => { if (e.target.open) app.ui.openBlock = 'staples'; else if (app.ui.openBlock === 'staples') app.ui.openBlock = null; } },
    h('summary', {}, `Staples (${staples.length})`),
    !featureOn(raw, 'staples') && h('p', { class: 'warn-text' }, 'Staples are switched off above, so these are not being added to lists.'),
    staples.length === 0 && h('p', { class: 'empty' }, 'No staples yet. Add the things you buy every week.'),
    h('ul', { class: 'staples' }, staples.map((st) => h('li', {},
      h('span', { class: 'grow' }, h('span', { class: 'name' }, st.name), !st.known ? h('span', { class: 'flagged-text' }, 'Not in the ingredient list')
        : sectionChip(categoryOf.get(String(st.name).toLowerCase()))),
      h('input', { type: 'text', class: 'staple-qty', inputmode: 'decimal', 'aria-label': `Amount of ${st.name}`,
        value: st.qty ?? '', placeholder: '1',
        onChange: (e) => onAction('stapleSet', st.name, e.target.value) }),
      h('span', { class: 'unit-fixed' }, unitWord(st.unit)),
      h('button', { class: 'ghost', title: `Remove ${st.name}`, 'aria-label': `Remove ${st.name}`, onClick: () => onAction('stapleRemove', st.name) }, '✕'),
    ))),
    h('div', { class: 'staple-add' },
      h('input', { type: 'text', list: 'staple-names', placeholder: 'Add a staple…', 'aria-label': 'Staple to add',
        value: add.name, autocomplete: 'off', onInput: (e) => { add.name = e.target.value; } }),
      h('input', { type: 'text', class: 'staple-qty', inputmode: 'decimal', placeholder: 'amount', 'aria-label': 'Amount',
        value: add.qty, onInput: (e) => { add.qty = e.target.value; } }),
      h('button', { onClick: () => onAction('stapleAdd') }, 'Add'),
    ),
    h('datalist', { id: 'staple-names' }, (raw.ingredients ?? []).map((i) => h('option', { value: i.name }))),
    h('p', { class: 'hint' }, 'Amounts are in the ingredient\'s shopping unit — "2 L" and "500 g" work too.'),
  );
}

/**
 * The ingredient list: where each ingredient goes on the shopping list and how
 * it is bought. Anything new, or never sorted, is flagged as needing attention
 * — it would otherwise sit in "Uncategorised" on every list.
 */
function ingredientsSection(app, { onAction }) {
  const raw = app.recipes.raw;
  const all = raw.ingredients ?? [];
  const attention = all.filter((i) => needsAttention(i).length > 0);
  const f = app.ui.ingFilter ?? (app.ui.ingFilter = { q: '', onlyAttention: attention.length > 0, touched: new Set() });

  const rows = () => {
    const q = f.q.trim().toLowerCase();
    // One fixed a moment ago stays in view, ticked, rather than jumping away
    // mid-edit; it goes when the filter or search changes.
    const pool = f.onlyAttention ? all.filter((i) => needsAttention(i).length > 0 || f.touched.has(i.name)) : all;
    const shown = pool.filter((i) => !q || String(i.name).toLowerCase().includes(q))
      .slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const capped = shown.slice(0, 60);
    return h('div', {},
      shown.length === 0 && h('p', { class: 'empty' }, f.onlyAttention ? 'Nothing needs attention.' : 'No ingredients match.'),
      h('ul', { class: 'ingredients' }, capped.map((ing) => ingredientRow(raw, ing, app.ui.counting?.name === ing.name ? app.ui.counting : null, (...a) => { f.touched.add(ing.name); return onAction(...a); }))),
      capped.length < shown.length && h('p', { class: 'hint' }, `Showing ${capped.length} of ${shown.length}. Search to find the rest.`),
    );
  };
  let list = rows();
  const redraw = () => { const n = rows(); list.replaceWith(n); list = n; };

  return h('details', { class: 'setup-block', open: app.ui.openBlock === 'ingredients' || null,
    onToggle: (e) => { if (e.target.open) app.ui.openBlock = 'ingredients'; else if (app.ui.openBlock === 'ingredients') app.ui.openBlock = null; } },
    h('summary', {}, 'Ingredient list', attention.length > 0 && h('span', { class: 'badge' }, `${attention.length} need attention`)),
    h('p', { class: 'hint' }, 'Where each ingredient goes on the shopping list, and how it is bought.'),
    h('div', { class: 'search-row' },
      h('input', { type: 'search', placeholder: `Search ${all.length} ingredients`, value: f.q, 'aria-label': 'Search ingredients',
        autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false',
        onInput: (e) => { f.q = e.target.value; f.touched.clear(); redraw(); } }),
    ),
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: f.onlyAttention, onChange: (e) => { f.onlyAttention = e.target.checked; f.touched.clear(); redraw(); } }),
      `Only ones needing a section, aisle or unit (${attention.length})`),
    list,
  );
}

function ingredientRow(raw, ing, counting, onAction) {
  const missing = needsAttention(ing);
  const cat = ing.shoppingCategory && ing.shoppingCategory !== 'Other' ? ing.shoppingCategory : '';
  const aisle = ing.aisle && ing.aisle !== 'Uncategorised' ? ing.aisle : '';
  const aisles = cat ? aislesFor(raw, cat) : [];
  const set = (field) => (e) => onAction('ingredientSet', ing.name, { [field]: e.target.value });
  return h('li', { class: `ing-edit ${missing.length ? 'attention' : ''}` },
    h('div', { class: 'ing-edit-name' }, h('strong', {}, ing.name),
      missing.length > 0 ? h('span', { class: 'flagged-text' }, `Needs ${missing.map((m) => (m === 'category' ? 'section' : m)).join(', ')}`) : sectionChip(cat)),
    h('div', { class: 'alloc' },
      h('select', { 'aria-label': `Section for ${ing.name}`,
        onChange: (e) => onAction('ingredientSet', ing.name, { shoppingCategory: e.target.value || 'Other',
          // A category's aisles are its own: an aisle from the old one is cleared.
          ...(aislesFor(raw, e.target.value).includes(aisle) ? {} : { aisle: 'Uncategorised' }) }) },
        h('option', { value: '' }, 'Section'),
        CATEGORIES.filter((c) => c !== 'Other').map((c) => h('option', { value: c, selected: c === cat }, c))),
      h('select', { 'aria-label': `Aisle of ${ing.name}`, disabled: !cat, onChange: (e) => onAction('ingredientSet', ing.name, { aisle: e.target.value || 'Uncategorised' }) },
        h('option', { value: '' }, 'Aisle'),
        [...aisles, ...(aisle && !aisles.includes(aisle) ? [aisle] : [])].map((a) => h('option', { value: a, selected: a === aisle }, a))),
      h('select', { 'aria-label': `How ${ing.name} is bought`, onChange: set('shoppingUnit') },
        h('option', { value: '' }, 'Bought by'),
        SHOPPING_UNITS.map((u) => h('option', { value: u.value, selected: u.value === (counting ? 'qty' : ing.shoppingUnit) }, u.label))),
    ),
    counting && countingBlock(ing, counting, onAction),
  );
}

/**
 * A measured food about to be counted: how many for each recipe that uses it.
 * Until that is answered nothing has changed, because "20 mL" left as it is
 * would be read as 20 of them.
 */
function countingBlock(ing, counting, onAction) {
  return h('div', { class: 'new-ing counting' },
    h('p', { class: 'hint' }, `How many to buy, each time ${ing.name} is used? The measure stays with the recipe as a note.`),
    h('ul', {}, counting.lines.map((l) => {
      const where = l.recipe ?? 'Every list (it is a staple)';
      return h('li', {},
        h('label', {},
          h('span', { class: 'grow' }, where, h('small', {}, l.used)),
          h('input', { type: 'text', class: 'staple-qty', inputmode: 'decimal', value: counting.counts[l.key],
            'aria-label': `How many ${ing.name} for ${where}`, onInput: (e) => { counting.counts[l.key] = e.target.value; } })));
    })),
    counting.error && h('p', { class: 'warn-text', role: 'alert' }, counting.error),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', disabled: counting.busy, onClick: () => onAction('countingSave') }, counting.busy ? 'Saving…' : 'Count it from now on'),
      h('button', { disabled: counting.busy, onClick: () => onAction('countingCancel') }, 'Leave it as it was')));
}

/**
 * Which folder this account is using, and whose it is. Each person signs in as
 * themselves; the folder belongs to one of them and is shared with the rest,
 * who reach it through a shortcut in their own OneDrive.
 */
function folderStatus(app, { onAction }) {
  const f = app.folder;
  const path = app.config.folder;
  const reconsent = app.auth?.needsSharedAccess && h('div', { class: 'refusal' },
    h('p', {}, 'This phone signed in before shared folders were supported. Sign in again to reach a folder someone else has shared with you.'),
    h('div', { class: 'actions' }, h('button', { class: 'primary', onClick: () => onAction('signIn') }, 'Sign in again')));

  if (f.state === 'checking') return h('div', {}, h('p', { class: 'hint' }, `Looking for ${path}…`), reconsent);
  if (f.state === 'error') {
    return h('div', {},
      h('p', { class: 'warn-text' }, `Couldn't look for ${path}: ${f.error}`),
      reconsent,
      h('div', { class: 'actions' }, h('button', { onClick: () => onAction('folderCheck') }, 'Try again')));
  }
  if (f.state === 'missing') {
    return h('div', {},
      h('p', { class: 'warn-text' }, `This Microsoft account can't see a ${path} folder.`),
      reconsent,
      h('p', { class: 'hint' }, 'If someone in the household already has one:'),
      h('ol', { class: 'steps' },
        h('li', {}, `They share their ${path.replace(/^\//, '')} folder with this account's email, from onedrive.com, with editing allowed (not view only).`),
        h('li', {}, 'On onedrive.com, signed in as this account: Shared → the folder → Add shortcut to My files.'),
        h('li', {}, 'Then tap Check again.'),
      ),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', onClick: () => onAction('folderCheck') }, 'Check again'),
        h('button', { onClick: () => onAction('folderCreate') }, `Start a new ${path.replace(/^\//, '')} folder here`),
      ),
      h('p', { class: 'hint' }, 'Only start a new one if nobody has — otherwise this phone would have a list of its own that no one else sees.'),
    );
  }
  if (f.state === 'found') {
    return h('div', {},
      h('p', { class: 'ok' }, f.shared
        ? `Connected to ${path}, shared by ${f.owner ?? 'another account'}`
        : `Connected to ${path} in this account's OneDrive`),
      f.others > 0 && f.via === 'chosen' && h('p', { class: 'hint' },
        `Chosen on this phone. This account can see ${f.others} other ${path.replace(/^\//, '')} folder${f.others > 1 ? 's' : ''} too.`),
      f.others > 0 && f.via !== 'chosen' && h('p', { class: 'warn-text' },
        `This account can also see ${f.others} other ${path.replace(/^\//, '')} folder${f.others > 1 ? 's' : ''}. `
        + 'If this phone\'s recipes or list do not match the others\', it may be using the wrong one.'),
      folderChooser(app, { onAction }),
      f.alsoShared && h('div', { class: 'refusal' },
        h('p', {}, `${f.alsoShared} has also shared a ${path.replace(/^\//, '')} folder with this account, but this phone is using one of its own — so nobody else sees what it does.`),
        h('p', { class: 'hint' }, `On onedrive.com, rename or delete this account's own ${path.replace(/^\//, '')} folder, add a shortcut to the shared one (Shared → the folder → Add shortcut to My files), then Check again.`),
        h('div', { class: 'actions' }, h('button', { onClick: () => onAction('folderCheck') }, 'Check again'))),
      reconsent,
    );
  }
  return reconsent || null;
}

/** Every folder of the household folder's name this account can see, to pick the right one. */
function folderChooser(app, { onAction }) {
  const fl = app.ui.folderList;
  if (!fl) {
    return h('div', { class: 'actions' },
      h('button', { onClick: () => onAction('folderList') }, 'Show the folders this account can see'));
  }
  if (fl.loading) return h('p', { class: 'hint' }, 'Looking at each folder…');
  if (fl.error) return h('p', { class: 'warn-text' }, `Couldn't list them: ${fl.error}`);
  const when = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '?');
  return h('ul', { class: 'folders' }, fl.items.map((c) => h('li', { class: c.current ? 'current' : '' },
    h('div', { class: 'grow' },
      h('strong', {}, c.owner ?? 'Unknown account'),
      h('small', {}, [
        c.shared ? ' — shared with this account' : ' — in this account\'s own OneDrive',
        c.recipes === null ? '' : c.recipes === 0 ? ' · no recipe file' : ` · ${c.recipes} recipes`,
        ` · changed ${when(c.modified)}`,
      ].join('')),
    ),
    c.current ? h('span', { class: 'ok' }, 'In use') : h('button', { onClick: () => onAction('folderChoose', c) }, 'Use this one'),
  )));
}

/**
 * A phone that shares with nobody, which a new one is, says so where it cannot
 * be missed, and takes the code there and then. The code is the same client id
 * Setup asks for, copied from a phone that has it: nobody types 36 characters.
 */
export function newPhoneCard(app, { onAction }) {
  if (app.shared || app.ui.alone) return null;
  const { clientId, authError } = app.config;
  let code = '';
  return h('div', { class: 'shopper' },
    h('p', { class: 'ask' }, clientId ? 'This phone is not connected' : 'Is there a family list already?'),
    h('p', { class: 'hint' }, clientId
      ? 'What you add here stays on this phone. Sign in to see the family\'s list.'
      : 'This phone has a list of its own for now. On a phone that is connected, open Setup, tap Copy the code for another phone, and send it to this one.'),
    app.ui.codeError && h('p', { class: 'warn-text' }, app.ui.codeError),
    authError && h('p', { class: 'warn-text' }, authError),
    h('form', { onSubmit: (e) => { e.preventDefault(); onAction('useCode', code); } },
      !clientId && h('input', { type: 'text', placeholder: 'Paste the code', 'aria-label': 'Code from a connected phone',
        autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', onInput: (e) => { code = e.target.value; } }),
      h('button', { class: 'primary', type: 'submit' }, clientId ? 'Sign in' : 'Connect')),
    h('button', { class: 'quiet', onClick: () => onAction('alone') }, 'Use this phone on its own'),
  );
}

/** The client id in whatever was pasted: the code alone, or the whole message it came in. */
export const codeIn = (text) => /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(text ?? '')?.[0].toLowerCase() ?? null;
