// The four screens: plan, list, wait list, recipes.
//
// Every one renders from derived state and is re-rendered by the store on any
// change (FR-SYNC-7). None reads state once and keeps it; there is no
// pull-to-refresh anywhere in this app.

import { h } from './dom.js';
import { groupForDisplay } from '../core/generate.js';
import { amountToBuy, looksTooMany } from '../core/units.js';
import { sizeText, saysWhose } from '../core/size.js';
import { lastHad } from '../core/library.js';
import { personIn } from '../core/initials.js';
import { CATEGORIES, formatMeasureQty, parseMeasureQty } from '../core/recipes-format.js';
import { COOKED, weeksLeft } from '../core/carryover.js';
import { signOf, sectionChip, pageSign, magnet } from './sign.js';
import { local } from '../data/persist.js';
import { refusal, roster } from './status.js';
import { editorView } from './editor.js';
import { GRAB_RECIPE_BOOKMARKLET } from '../core/web-import.js';

/**
 * A search box whose results redraw beneath it. The box itself is never
 * rebuilt while someone types in it: phone keyboards build each word in
 * stages (composition), and a replaced box loses the word half-built — the
 * letters vanish, or come back doubled. A filter beside it (a category, say)
 * redraws the same results the same way.
 */
function searchWithResults({ value, placeholder, label = placeholder, onSearch, results, filter = null }) {
  let query = value;
  let list = h('div', {}, results(query));
  const redraw = () => {
    const next = h('div', {}, results(query));
    list.replaceWith(next);
    list = next;
  };
  const box = h('input', {
    type: 'search', placeholder, value, 'aria-label': label,
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false',
    onInput: (e) => { query = e.target.value; onSearch(query); redraw(); },
  });
  const select = filter && h('select', {
    class: 'filter', 'aria-label': filter.label,
    onChange: (e) => { filter.onChange(e.target.value); redraw(); },
  }, filter.options.map(([v, label]) => h('option', { value: v, selected: v === filter.value }, label)));
  return [select ? h('div', { class: 'search-row' }, box, select) : box, list];
}

/** Category choices for a recipe filter: every category in use, and slow cooker. */
function categoryFilter(recipes, value, onChange) {
  const cats = [...new Set([...recipes.values()].map((r) => r.category || 'Uncategorised'))].sort((a, b) => a.localeCompare(b));
  return {
    label: 'Category', value, onChange,
    options: [['', 'Any category'], ['__all', 'All, A to Z'], ...cats.map((c) => [c, c]), ['__slow', 'Slow cooker']],
  };
}
const inCategory = (r, cat) => !cat || cat === '__all' || (cat === '__slow' ? r.slowCooker : (r.category || 'Uncategorised') === cat);

const things = (n) => `${n} thing${n === 1 ? '' : 's'}`;

// -- What to have -----------------------------------------------------------

const DINNERS = new Set(['Meat (Red)', 'Meat (White)', 'Seafood', 'Vegetable']);
const DAY = 86400000;
const LATELY = 21 * DAY;

/**
 * Dinners to choose from when nothing has been asked for. The ones not had for
 * longest come first, then the ones never had, in an order that is new each
 * week and the same on every phone. What was had lately comes last.
 */
export function dinnerIdeas(recipes, history, now = Date.now()) {
  const week = Math.floor(now / (7 * DAY));
  const shuffled = (id) => { let n = week + 7; for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619) >>> 0; return n; };
  const rank = (r) => {
    if (!history.has(r.id)) return 1;
    return now - Date.parse(history.get(r.id)) >= LATELY ? 0 : 2;
  };
  const when = (r) => Date.parse(history.get(r.id) ?? 0);
  return [...recipes.values()].filter((r) => DINNERS.has(r.category))
    .sort((a, b) => rank(a) - rank(b) || when(a) - when(b) || shuffled(a.id) - shuffled(b.id));
}

// -- Plan -------------------------------------------------------------------

export function planView(app, { onAction }) {
  const { recipes } = app.library;
  const sels = app.selections;
  const history = app.history;
  const search = app.ui.search ?? '';

  const chosen = [...sels.values()].sort((a, b) => a.recipeId.localeCompare(b.recipeId));
  const meals = (n) => (n > 0 ? `${n} meal${n === 1 ? '' : 's'}` : null);

  const nameOf = (sel) => recipes.get(sel.recipeId)?.name ?? sel.recipeId;
  const missing = app.missing();
  /** A chosen meal's name, which opens its recipe (if the book still has it). */
  const title = (sel) => (recipes.has(sel.recipeId)
    ? h('button', { class: 'link meal-name', onClick: () => onAction('openRecipe', sel.recipeId) }, nameOf(sel))
    : h('strong', {}, nameOf(sel)));

  /** One meal on the fridge door: `second` is the line under its name, `ends` its buttons. */
  const slip = (sel, second, ...ends) => h('li', { class: `meal ${sel.status}` },
    magnet(recipes.get(sel.recipeId)?.category),
    h('div', { class: 'grow' }, title(sel), missingNote(missing, sel.recipeId), second),
    ends);
  const forHow = (sel) => h('span', { class: 'for' }, sel.status === COOKED ? 'Cooked' : `Serves ${sel.servings}`);

  // Locked while the shop is on, but still there to read: "what was the leek
  // for?" gets asked in the shop.
  if (!app.can.canEditMenu) {
    return h('section', { class: 'has-paper' },
      menuPaper(app, chosen),
      h('div', { class: 'door' },
        pageSign("This week's menu", meals(chosen.length), true),
        h('ul', { class: 'chosen' }, chosen.map((sel) => slip(sel, forHow(sel))))),
      chosen.length > 0 && h('div', { class: 'actions' }, h('button', { onClick: () => onAction('print') }, 'Print the menu for the fridge')),
      refusal(app, 'canEditMenu', onAction),
    );
  }

  const { id } = app.shop;
  // Bought for at an earlier shop, so these are what there is to cook. Until
  // the next shop that is most of the menu, and nothing is wrong with it.
  const toCook = chosen.filter((s) => weeksLeft(s, id) > 0);
  const next = chosen.filter((s) => weeksLeft(s, id) === 0);

  const remove = (sel) => h('button', { class: 'icon', 'aria-label': `Remove ${nameOf(sel)}`, title: `Remove ${nameOf(sel)}`,
    onClick: () => onAction('unplan', sel.recipeId), html: CROSS });

  const picker = (list) => h('ul', { class: 'picker' }, list.map((r) => {
    const sel = sels.get(r.id);
    const on = sel && sel.status !== COOKED;
    return h('li', { dataset: { line: `add ${r.id}` } },
      h('button', { class: 'link grow', onClick: () => onAction('openRecipe', r.id) },
        r.name,
        // How many it is for, before choosing it; and the cook-history signal
        // belongs where recipes are chosen, not only in a separate history
        // view (FR-REC-4).
        h('span', { class: 'since' }, [on && weeksLeft(sel, id) === 0 ? 'In the next shop' : `Serves ${r.servings}`,
          !app.ui.planCat && r.category,
          history.has(r.id) && lastHad(history.get(r.id))].filter(Boolean).join('. ')),
        missingNote(missing, r.id),
      ),
      // Once added, the number can be changed right here.
      on && weeksLeft(sel, id) === 0
        ? servingsChoice(app, sel, r.name, onAction)
        // Bought for already: to be cooked, not bought again. Unless it has
        // been waiting so long that what was bought may be past using.
        : on && weeksLeft(sel, id) === 1 ? h('span', { class: 'since' }, 'Ready to cook')
        : h('button', { 'aria-label': `Add ${r.name}`, onClick: () => onAction('plan', r.id, r.servings) }, on ? 'Add again' : 'Add'));
  }));
  const matching = (q) => [...recipes.values()]
    .filter((r) => (!q || r.name.toLowerCase().includes(q.toLowerCase())) && inCategory(r, app.ui.planCat))
    .sort((a, b) => a.name.localeCompare(b.name));
  // Until something is asked for: dinners, not the whole book from A.
  const ideas = dinnerIdeas(recipes, history);
  const shown = app.ui.ideas ?? 8;
  const results = (q) => {
    if (!q.trim() && !app.ui.planCat) {
      return [
        h('h2', {}, 'Dinner ideas'),
        picker(ideas.slice(0, shown)),
        ideas.length > shown && h('button', { class: 'wide more', onClick: () => onAction('moreIdeas', shown + 12) }, 'More ideas'),
      ];
    }
    const all = matching(q.trim());
    return [picker(all), all.length === 0 && h('p', { class: 'empty' }, 'No recipe by that name.')];
  };

  const { planning } = app;
  const waiting = toCook.filter((s) => s.status !== COOKED).length;
  return h('section', { class: 'has-paper' },
    menuPaper(app, chosen),

    // Bought for, so it can be cooked. While the next shop is being planned
    // with nothing left to cook, there is no need to say so.
    (toCook.length > 0 || !planning) && h('div', { class: 'door' },
      pageSign('Ready to cook', meals(waiting), true),
      toCook.length === 0
        ? h('p', { class: 'empty' }, 'Nothing yet. Meals come here once you have shopped for them.')
        : h('ul', { class: 'chosen' }, toCook.map((sel) => slip(sel, [
            sel.status === COOKED ? forHow(sel) : h('div', { class: 'under' }, forHow(sel),
              h('button', { class: 'quiet', onClick: () => onAction('cooked', sel.recipeId) }, 'Cooked')),
            // Carried twice, it must be resolved, not carried silently again (FR-MENU-5).
            sel.status !== COOKED && weeksLeft(sel, id) > 1 && h('span', { class: 'flagged-text' }, 'Left over twice. Cook it, remove it, or add it to the next shop'),
          ],
          remove(sel)))),
    ),

    // A new shop is started on purpose, and only then can meals be added: until
    // then there is no list for their ingredients to go on.
    !planning && [
      h('button', { class: 'primary wide', onClick: () => onAction('startPlanning') }, 'Plan the next shop'),
      h('p', { class: 'hint settle-note' }, 'Choose the meals to buy for. The staples go on the list too.'),
    ],

    planning && [
      h('div', { class: 'door next-shop' },
        pageSign('Next shop', meals(next.length), true),
        // Chosen meals sit above the search: below it, a category with dozens
        // of recipes pushes them off the screen.
        next.length === 0
          ? [h('p', { class: 'empty' }, 'Choose the meals to buy for.'),
              h('button', { class: 'quiet', onClick: () => onAction('stopPlanning') }, 'Not planning yet')]
          : h('ul', { class: 'chosen' }, next.map((sel) => slip(sel,
              sel.status === COOKED ? forHow(sel) : servingsChoice(app, sel, nameOf(sel), onAction), remove(sel))))),

      h('h2', { class: 'add-meal' }, 'Add a meal'),
      searchWithResults({
        value: search, placeholder: 'Search recipes', label: 'Add a meal', results,
        onSearch: (q) => { app.ui.search = q; },
        filter: categoryFilter(recipes, app.ui.planCat ?? '', (c) => { app.ui.planCat = c; }),
      }),
    ],

    chosen.length > 0 && h('div', { class: 'actions' }, h('button', { onClick: () => onAction('print') }, 'Print the menu for the fridge')),

    // The two things to do next, in reach however many meals are chosen.
    next.length > 0 && h('div', { class: 'plan-bar' },
      h('button', { onClick: (e) => {
        const at = e.target.closest('section');
        at.querySelector('.search-row input').focus({ preventScroll: true });
        at.querySelector('.add-meal').scrollIntoView();
      } }, 'Add a meal'),
      h('button', { class: 'primary', onClick: () => onAction('lock') }, 'Start shopping')),
  );
}

/**
 * How many a meal is for (FR-MENU-1): the phone's own wheel to choose from.
 * Only while it is still to be shopped for. Afterwards, a different number
 * would be a different amount from what was bought.
 */
function servingsChoice(app, sel, name, onAction) {
  const most = Math.max(12, sel.servings, 2 * (app.library.recipes.get(sel.recipeId)?.servings ?? 0));
  return h('select', { class: 'serves', 'aria-label': `How many ${name} is for`,
    onChange: (e) => onAction('plan', sel.recipeId, Number(e.target.value)) },
  Array.from({ length: most }, (_, i) => h('option', { value: i + 1, selected: i + 1 === sel.servings }, `Serves ${i + 1}`)));
}

const CROSS = '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M4 4l14 14M18 4L4 18"/></svg>';
const TICK = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg>';

/** The week's menu on paper, for the fridge door: a box to tick with a pen as each meal is cooked. */
function menuPaper(app, chosen) {
  const { recipes } = app.library;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return h('div', { class: 'on-paper menu-paper' },
    h('h1', {}, "This week's menu"),
    h('p', { class: 'paper-note' }, `Planned ${today}. Tick each meal off as you cook it.`),
    h('ul', {}, chosen.map((sel) => {
      const r = recipes.get(sel.recipeId);
      return h('li', {},
        h('span', { class: 'pen-box' }, sel.status === COOKED && '✓'),
        h('span', { class: 'grow' }, h('strong', {}, r?.name ?? sel.recipeId),
          h('span', { class: 'for' }, [`Serves ${sel.servings}`, r?.slowCooker && 'slow cooker'].filter(Boolean).join(', '))),
      );
    })),
  );
}

// -- Shopping list ----------------------------------------------------------

export function listView(app, { onAction }) {
  const { id, phase } = app.shop;
  // Straight after a shop, "are they still there?" is a silly question. It is
  // one for when the next shop is being planned.
  const planning = phase !== 'open' && [...app.selections.values()].some((s) => s.status !== COOKED && weeksLeft(s, id) === 0);
  const { lines: visible, atHome, problems } = app.list();
  const { who, letter } = app.ticks();
  const done = (l) => who.has(l.ingredientId);
  const twice = app.boughtTwice();
  const shopping = phase === 'open';
  const view = { app, onAction, who, letter, twice, done, shopping };

  const ticked = visible.filter(done).length;
  const remaining = visible.length - ticked;
  // "Hide ticked" is this phone's choice alone: what is in the trolley is still
  // ticked for everyone, it just stops taking up this screen.
  const hiding = app.ui.hideDone && ticked > 0;
  const departments = groupForDisplay(visible, { categoryOrder: CATEGORIES });
  atHome.sort((a, b) => a.name.localeCompare(b.name));

  return h('section', { class: 'list has-paper' },
    shopping
      ? h('h1', { class: 'unseen' }, 'Shopping list')
      : [
          pageSign('Shopping list', visible.length > 0 ? things(visible.length) : null),
          h('p', { class: 'hint' }, visible.length === 0
            ? 'Nothing on it yet. Plan the next shop, or add to the Wait list.'
            : 'Tap Have it on anything already in the house. Once shopping starts, things can be added but not taken off.'),
        ],
    shopping && shopperCard(app, { onAction }),
    // One line, then the list. What is pressed once a shop, if that, is folded away.
    shopping && h('div', { class: 'shop-bar' },
      roster(app) ?? h('span', {}),
      h('button', { class: 'quiet fold', 'aria-expanded': String(!!app.ui.shopMenu), onClick: () => onAction('shopMenu', !app.ui.shopMenu) }, 'More')),
    shopping && app.ui.shopMenu && h('div', { class: 'shop-menu' },
      keepAwake(app, onAction),
      (ticked > 0 || app.ui.hideDone) && h('label', { class: 'check hide-done' },
        h('input', { type: 'checkbox', checked: !!app.ui.hideDone, onChange: (e) => onAction('hideDone', e.target.checked) }),
        hiding ? `Hide ticked (${ticked})` : 'Hide ticked'),
      h('div', { class: 'actions' },
        visible.length > 0 && h('button', { onClick: () => onAction('print') }, 'Print'),
        app.can.canGoBack && h('button', { onClick: () => onAction('unlock') }, 'Back to planning'))),

    app.ui.backError && h('p', { class: 'warn-text' }, app.ui.backError),

    departments.map((d) => departmentView(d, view, hiding)),

    !shopping && !app.planning && [
      h('button', { class: 'primary wide', onClick: () => onAction('startPlanning') }, 'Plan the next shop'),
      h('p', { class: 'hint' }, 'Puts the staples on this list, and opens Plan to choose the meals.'),
    ],

    // Pantry items the household usually has in (when that option is on, in
    // Setup): kept off the buy list, one tap away from it.
    atHome.length > 0 && h('details', { class: 'athome', open: app.ui.atHomeOpen || null,
      onToggle: (e) => { app.ui.atHomeOpen = e.target.open; } },
      h('summary', {}, `At home already (${atHome.length})`),
      h('p', { class: 'hint' }, 'Things you usually have. Tap Need it for anything you are out of.'),
      h('ul', {}, atHome.map((l) => h('li', { dataset: { line: l.ingredientId } },
        h('span', { class: 'grow' }, h('span', { class: 'name' }, l.name), sizeNote(app, l), lineFor(app, l), tooManyNote(l)),
        h('span', { class: 'qty' }, amount(l)),
        app.can.canAddLines && h('button', { onClick: () => onAction('addLine', l.ingredientId) }, 'Need it'),
      ))),
    ),

    problems.length > 0 && h('div', { class: 'caution' },
      h('p', {}, 'These could not be put on the list:'),
      h('ul', {}, problems.map((p) => h('li', {}, `${p.kind === 'unknown-recipe' ? 'A recipe that is no longer in the book' : 'An ingredient that is not in the list'}: ${p.ingredientId ?? p.recipeId}`))),
    ),

    // At the end, where the list runs out: not under a thumb all the way round.
    app.can.canClose && h('button', { class: `wide ${remaining === 0 ? 'primary' : ''}`, onClick: () => onAction('close') }, 'Finish shopping'),
    app.can.canLock && visible.length > 0 && [
      h('button', { class: `wide ${app.planning ? 'primary' : ''}`, onClick: () => onAction('lock') }, 'Start shopping'),
      h('p', { class: 'hint settle-note' }, 'Starts the shop on every phone, and locks the menu. Print the paper copies after this.'),
    ],

    listPaper(view, departments, { atHome: app.ui.atHomeOpen ? atHome : [], count: remaining }),
  );
}

/**
 * Who is shopping with this phone. Asked once the shop has started, because the
 * name is what puts a letter on everything they tick; answering also puts them
 * on the roster. Ticking without answering works, and shows a plain tick.
 */
function shopperCard(app, { onAction }) {
  if (app.named && app.presence.joined) return null;
  if (app.named) {
    return h('div', { class: 'shopper' }, h('div', { class: 'title-row' },
      h('p', { class: 'ask' }, `Shopping as ${personIn(app.identity.nickname)}?`),
      h('button', { class: 'primary', onClick: () => onAction('join') }, "I'm shopping")));
  }
  let name = '';
  const start = (e) => { e.preventDefault(); if (name.trim()) onAction('iAm', name); };
  return h('div', { class: 'shopper' },
    h('p', { class: 'ask' }, 'Who is shopping with this phone?'),
    h('p', { class: 'hint' }, 'Your letter goes on everything you tick, so the others can see who has what.'),
    h('form', { onSubmit: start },
      h('input', { type: 'text', placeholder: 'Your name', 'aria-label': 'Your name', autocomplete: 'given-name', enterkeyhint: 'done',
        onInput: (e) => { name = e.target.value; } }),
      h('button', { class: 'primary', type: 'submit' }, 'Start')),
  );
}

/** One section of the shop: its sign, which stays overhead while you are in it, and what to get there. */
function departmentView(d, view, hiding) {
  const { app, onAction, done, shopping } = view;
  const all = d.aisles.flatMap((a) => a.lines);
  const togo = all.filter((l) => !done(l)).length;
  const finished = shopping && togo === 0;
  const folded = app.ui.folds?.[d.category] ?? (finished && !!app.ui.autoFold?.has(d.category));
  const [cls, name] = signOf(d);
  const aisles = d.aisles
    .map((a) => ({ aisle: a.aisle, lines: hiding ? a.lines.filter((l) => !done(l)) : a.lines }))
    .filter((a) => a.lines.length > 0);

  return h('div', { class: `dept ${cls} ${finished ? 'finished' : ''}`, dataset: { dept: d.category } },
    h('h2', { class: 'sign' }, h('button', { 'aria-expanded': String(!folded), onClick: () => onAction('fold', d.category, !folded) },
      h('span', {}, name),
      h('span', { class: 'count' }, !shopping ? things(all.length) : finished ? `${all.length > 1 ? `All ${all.length} in` : 'In'} the trolley` : `${togo} left`))),
    !folded && aisles.map((a) => h('div', { class: 'aisle' },
      d.aisles.length > 1 && h('h3', {}, a.aisle),
      h('ul', {}, a.lines.map((l) => lineView(l, view))),
    )),
  );
}

function lineView(l, { app, onAction, who, letter, twice, done, shopping }) {
  const text = h('span', { class: 'grow' },
    h('span', { class: 'name' }, l.name),
    sizeNote(app, l),
    lineFor(app, l),
    // A preference note is shown only where it matters (FR-ING-3/4).
    l.preference && h('span', { class: 'pref' }, l.preference),
    tooManyNote(l),
    // Ticked on two phones at once: probably two in the trolleys.
    twice.has(l.ingredientId) && h('span', { class: 'flagged-text' }, `Got twice: ${sayBoth(twice.get(l.ingredientId))}`),
  );
  const qty = h('span', { class: 'qty' }, amount(l));
  if (!shopping) {
    return h('li', { dataset: { line: l.ingredientId } }, text, qty,
      app.can.canRemoveLines && h('button', { 'aria-label': `Have ${l.name} already`, onClick: () => onAction('suppress', l.ingredientId) }, 'Have it'));
  }
  const by = who.get(l.ingredientId) ?? [];
  const letters = by.map((name) => letter.get(name)).filter(Boolean);
  const said = by.length > 0 ? `, ticked by ${sayBoth(by.map((n) => (n ? personIn(n) : 'a phone with no name')))}` : '';
  return h('li', { class: done(l) ? 'done' : '', dataset: { line: l.ingredientId } },
    h('label', {},
      h('span', { class: 'tick' },
        h('input', { type: 'checkbox', checked: done(l), 'aria-label': `${l.name}, ${amount(l)}${said}`,
          onChange: (e) => onAction('tick', l.ingredientId, e.target.checked) }),
        !done(l) ? h('span', { class: 'box' })
          : letters.length === 0 ? h('span', { class: 'box unnamed', html: TICK })
          : h('span', { class: `box ${letters.length > 1 ? 'both' : letters[0].length > 1 ? 'pair' : ''}` }, letters.join('+'))),
      text, qty));
}

const sayBoth = (names) => names.map((n) => (n === 'you' || n === 'another phone' ? n : personIn(n))).join(' and ').replace(/^./, (c) => c.toUpperCase());

const mealsOf = (app, l) => [...new Set(l.sources.filter((s) => s.kind === 'recipe' || s.kind === 'missed')
  .map((s) => app.library.recipes.get(s.recipeId)?.name ?? s.recipeId))];

/** "Kidney beans (tin) 420". Said, not corrected: only the recipe can say. */
const tooManyNote = (l) => looksTooMany(l) && h('span', { class: 'flagged-text' }, 'This number looks too big');

/** Which size of meat or tin to pick up: "Needs a 2 kg piece" (size.js). */
const sizeNote = (app, l) => {
  const text = sizeText(l, (id) => app.library.recipes.get(id)?.name ?? id);
  return text && h('span', { class: 'pref size' }, text);
};

/** How much, or nothing for a line whose reason has gone. */
const amount = (l) => (l.gone ? '' : amountToBuy(l));

/**
 * What a line is for: the meals that need it, or the Wait list. A staple says
 * nothing: it is on every list, and the word on every other line was noise.
 */
function lineFor(app, l) {
  if (l.gone) return h('span', { class: 'for' }, 'Ticked before it was taken off the menu');
  const meals = mealsOf(app, l);
  const asked = l.sources.filter((s) => s.kind === 'waitlist');
  const notes = asked.map((s) => s.note).filter(Boolean);
  // A meal the size line has named already is not named again.
  const rest = mealsOf(app, { sources: l.sources.filter((s) => !saysWhose(l, s)) });
  const usual = meals.length > 0 && l.sources.some((s) => s.kind === 'staple');
  const also = rest.length < meals.length ? 'Also for' : 'For';
  // One line on the screen, so the names of the meals come last: they are what
  // can be cut short, and Plan has them in full.
  const parts = [
    l.sources.some((s) => s.kind === 'missed') && 'Missed last time',
    asked.length > 0 && !asked.some((s) => s.text) && 'From the Wait list',
    usual && 'The usual, and more',
    rest.length > 0 && `${also} ${rest.length > 1 ? `${rest.length} meals: ` : ''}${rest.join(', ')}`,
  ].filter(Boolean);
  // What someone wrote is never cut.
  return [
    notes.length > 0 && h('span', { class: 'for' }, notes.join('. ')),
    parts.length > 0 && h('span', { class: 'for one-line', title: parts.join('. ') }, parts.join('. ')),
  ];
}

/**
 * The list on paper: something to shop from if the phones let everyone down.
 * One each, with room to say who is taking which section, a box for a tick or a
 * letter, and lines for what was forgotten.
 */
function listPaper({ app, who, letter, done, shopping }, departments, { atHome, count }) {
  const now = new Date();
  const at = `${now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  const row = (l) => h('li', {},
    h('span', { class: `pen-box ${(who.get(l.ingredientId) ?? []).length > 1 ? 'both' : ''}` }, done(l) && ((who.get(l.ingredientId) ?? []).map((n) => letter.get(n)).filter(Boolean).join('+') || '✓')),
    h('span', { class: 'grow' }, h('span', { class: 'name' }, l.name), sizeNote(app, l), lineFor(app, l), l.preference && h('span', { class: 'pref' }, l.preference),
      looksTooMany(l) && h('span', { class: 'pref' }, 'This number looks too big')),
    h('span', { class: 'qty' }, amount(l)));
  const heading = (name) => h('h2', {}, h('span', {}, name), h('span', { class: 'whose' }, 'Who'));

  return h('div', { class: 'on-paper' },
    h('h1', {}, 'Shopping list'),
    h('p', { class: 'paper-note' }, `${things(count)} to get. Printed ${at}${shopping ? ', part-way through the shop' : ''}.`),
    h('div', { class: 'columns' },
      departments.map((d) => h('div', {},
        heading(signOf(d)[1]),
        d.aisles.map((a) => [d.aisles.length > 1 && h('h3', {}, a.aisle), h('ul', {}, a.lines.map(row))]))),
      atHome.length > 0 && h('div', {}, h('h2', {}, 'At home already'), h('ul', {}, atHome.map(row))),
      h('div', {}, h('h2', {}, 'Also'), h('ul', {}, Array.from({ length: 5 }, () => h('li', { class: 'blank' }, h('span', { class: 'pen-box' }))))),
      h('p', { class: 'after' }, h('b', {}, 'If the phones let you down: '),
        'carry on here. Put your letter in the box for each thing you get. Afterwards, tick the same things on one phone before anyone taps Finish shopping.'),
    ),
  );
}

// -- Wait list --------------------------------------------------------------

export function waitListView(app, { onAction }) {
  const { ingredients } = app.library;
  const items = app.waitList();
  const search = app.ui.waitSearch ?? '';
  const results = (q) => {
    const text = q.trim();
    const matches = text
      ? [...ingredients.values()].filter((i) => i.name.toLowerCase().includes(text.toLowerCase())).slice(0, 12)
      : [];
    const exact = matches.some((i) => i.name.toLowerCase() === text.toLowerCase());
    return (matches.length > 0 || text) && h('ul', { class: 'picker' },
      matches.map((i) => h('li', {},
        h('span', { class: 'grow' }, h('span', { class: 'name' }, i.name)),
        sectionChip(i.category),
        h('button', { 'aria-label': `Add ${i.name}`, onClick: () => onAction('addWait', i.id) }, 'Add'),
      )),
      // Anything else — bin bags, birthday candles — goes on as typed, on a
      // line of its own under "Wait list" on the shopping list.
      text && !exact && h('li', { class: 'free' },
        h('span', { class: 'grow' }, h('strong', {}, text), h('span', { class: 'for' }, 'Not an ingredient we know')),
        h('button', { onClick: () => onAction('addWaitText', text) }, 'Add as typed'),
      ),
    );
  };

  return h('section', {},
    pageSign('Wait list', items.length > 0 ? things(items.length) : null),
    // Said at the top, before anyone goes looking for a way to remove something
    // (FR-WAIT-2). Under the last item, it was missed.
    app.can.canRemoveWaitList
      ? h('p', { class: 'hint' }, 'Anything running low. It stays here until someone buys it or removes it.')
      : h('p', { class: 'locked' }, 'During a shop you can add things, but not remove them until it is finished. Anything ticked comes off by itself.'),

    searchWithResults({
      value: search, placeholder: 'Add something running low', results,
      onSearch: (q) => { app.ui.waitSearch = q; },
    }),

    items.length === 0
      ? h('p', { class: 'empty' }, 'Nothing waiting.')
      : h('ul', { class: 'waitlist' }, items.map((item) => {
          const ing = ingredients.get(item.ingredientId);
          const name = item.text ?? ing?.name ?? item.ingredientId;
          return h('li', {},
            h('span', { class: 'grow' }, h('span', { class: 'name' }, name), item.note && h('span', { class: 'for' }, item.note),
              item.needs && h('span', { class: 'for' }, 'Missed for ',
                item.needs.map((n) => app.library.recipes.get(n.recipeId)?.name ?? n.recipeId).join(', '))),
            sectionChip(ing?.category),
            app.can.canRemoveWaitList && h('button', { class: 'icon', 'aria-label': `Remove ${name}`, title: `Remove ${name}`,
              onClick: () => onAction('removeWait', item.id), html: CROSS }));
        })),
  );
}

// -- Recipes ----------------------------------------------------------------

/** "2 ¼ cup", "300 g", "2" — as the cook measures it, not as the shop sells it. */
function lineAmount(l, ing) {
  if (l.displayUnit) return `${l.displayQty} ${l.displayUnit === 'cup' && parseMeasureQty(l.displayQty) > 1 ? 'cups' : l.displayUnit}`;
  const unit = ing?.shoppingUnit && ing.shoppingUnit !== 'qty' ? ` ${ing.shoppingUnit}` : '';
  return `${formatMeasureQty(l.quantity)}${unit}`;
}

export function recipesView(app, { onAction }) {
  if (app.ui.draft) return editorView(app, { onAction });
  if (app.ui.importing) return importView(app, { onAction });

  const { recipes, ingredients } = app.library;
  const history = app.history;
  const search = app.ui.recipeSearch ?? '';
  const rs = app.recipes.status();

  const missing = app.missing();
  const results = (q) => {
    const all = [...recipes.values()]
      .filter((r) => (!q || r.name.toLowerCase().includes(q.toLowerCase())) && inCategory(r, app.ui.recipeCat))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [
      all.length === 0 && h('p', { class: 'empty' }, 'No recipes match.'),
      h('ul', { class: 'picker' }, all.map((r) => h('li', {},
        h('button', { class: 'link grow', onClick: () => onAction('openRecipe', r.id) }, r.name,
          (r.slowCooker || history.has(r.id)) && h('span', { class: 'since' },
            [r.slowCooker && 'Slow cooker', history.has(r.id) && lastHad(history.get(r.id))].filter(Boolean).join('. ')),
          missingNote(missing, r.id)),
      ))),
    ];
  };

  return h('section', {},
    pageSign('Recipes', String(recipes.size), true),
    app.recipes.raw && h('div', { class: 'actions tight' },
      h('button', { onClick: () => onAction('newRecipe') }, 'New recipe'),
      h('button', { onClick: () => onAction('importOpen') }, 'Import from a website'),
    ),
    // Never show a saved copy as if it were current (FR-SYNC-2).
    rs.state === 'error' && h('p', { class: 'warn-text' },
      `Showing the copy saved on this device — couldn't check ${rs.path} for changes.`),
    rs.state === 'missing' && h('p', { class: 'warn-text' },
      `There is no recipe file at ${rs.path}. See Setup.`),
    searchWithResults({
      value: search, placeholder: 'Search recipes', results,
      onSearch: (q) => { app.ui.recipeSearch = q; },
      filter: categoryFilter(recipes, app.ui.recipeCat ?? '', (v) => { app.ui.recipeCat = v; }),
    }),
  );
}

/**
 * Cooking or shopping from the phone: the screen dimming was the complaint.
 * One choice for both, remembered on this device (Setup has the same switch).
 */
const keepAwake = (app, onAction) => app.wake.supported && h('label', { class: 'keep-awake' },
  h('input', { type: 'checkbox', checked: app.wake.wanted, onChange: (e) => onAction('keepAwake', e.target.checked) }),
  'Keep the screen on');

/** "Missing: Leek" under a recipe that a shop came home without something for. */
const missingNote = (missing, recipeId) => missing.has(recipeId)
  && h('span', { class: 'flagged-text missing' }, `Missing: ${missing.get(recipeId).join(', ')}`);

// Where the cook is up to: ingredients got out, and the step they are on. Kept
// on this phone only, so the app being closed half-way does not lose the place,
// and forgotten by the next day.
const HALF_DAY = 12 * 3600000;
function placeIn(app, id) {
  const kept = app.ui.cook ?? local.get('cook');
  return kept?.id === id && Date.now() - kept.at < HALF_DAY ? kept : { id, got: [], step: null };
}
function keepPlace(app, place) {
  app.ui.cook = { ...place, at: Date.now() };
  local.set('cook', app.ui.cook);
}

/** What is in a recipe and how it is made, to cook from: tap what you have got, and the step you are on. */
function recipeBody(app, r) {
  const { ingredients } = app.library;
  const place = placeIn(app, r.id);
  const root = h('div', { class: 'cook' });
  // Marked in place, without a redraw: the page must not move under a wet finger.
  const mark = () => {
    for (const b of root.querySelectorAll('[data-got]')) b.setAttribute('aria-pressed', String(place.got.includes(Number(b.dataset.got))));
    for (const b of root.querySelectorAll('[data-step]')) {
      const n = Number(b.dataset.step);
      b.setAttribute('aria-pressed', String(n === place.step));
      b.classList.toggle('past', place.step !== null && n < place.step);
    }
  };
  const got = (i) => { place.got = place.got.includes(i) ? place.got.filter((x) => x !== i) : [...place.got, i]; keepPlace(app, place); mark(); };
  const at = (n) => { place.step = place.step === n ? null : n; keepPlace(app, place); mark(); };

  const amounts = (cls) => {
    let section = null;
    return h('ul', { class: cls }, (r.lines ?? []).map((l, i) => {
      const ing = ingredients.get(l.ingredientId);
      const heading = l.section && l.section !== section ? h('h3', {}, l.section) : null;
      section = l.section;
      return [heading, h('li', {}, h('button', { class: 'line', dataset: { got: i }, onClick: () => got(i) },
        h('b', {}, l.garnish || l.quantity === 0 ? '' : lineAmount(l, ing)),
        h('span', { class: 'grow' }, ing?.name ?? l.ingredientId, l.descriptor && h('small', {}, `, ${l.descriptor}`))))];
    }));
  };

  root.append(...[
    h('h2', {}, 'Ingredients'),
    amounts('amounts'),
    r.method?.length > 0 && h('div', { class: 'making' },
      methodList(r.method, at),
      // Held at the foot of the screen for as long as the method is on it.
      h('details', { class: 'at-hand', open: app.ui.atHand || null, onToggle: (e) => {
        app.ui.atHand = e.target.open;
        // Opened over the step they are on: bring that step up above it.
        const step = e.target.open && root.querySelector('.method [aria-pressed="true"]')?.getBoundingClientRect();
        const top = e.target.getBoundingClientRect().top;
        if (step && step.bottom > top && step.top < window.innerHeight) window.scrollBy(0, step.bottom - top + 12);
      } },
        h('summary', {}, 'Ingredients'),
        amounts('amounts-again'))),
    r.notes && h('div', {}, h('h2', {}, 'Notes'), h('p', {}, r.notes)),
  ].filter(Boolean));
  mark();
  return root;
}

/**
 * One recipe, the same wherever it was opened from. It sits over the tab it was
 * opened on, so the cross (or the phone's Back button) returns to that place.
 */
export function recipeView(app, r, { onAction }) {
  const sel = app.selections.get(r.id);
  const on = sel && sel.status !== COOKED;
  const onNext = on && weeksLeft(sel, app.shop.id) === 0;
  const edit = app.can.canEditMenu;
  // Added only to a shop being planned, and not while it waits to be cooked.
  const canAdd = edit && app.planning && (!on || weeksLeft(sel, app.shop.id) > 1);
  return h('section', {},
    h('div', { class: 'recipe-bar' },
      h('h1', { class: 'recipe-name' }, r.name),
      h('button', { class: 'close-recipe', title: 'Close', 'aria-label': 'Close the recipe',
        onClick: () => onAction('closeRecipe'), html: CROSS }),
    ),
    h('p', { class: 'hint about' },
      [`Serves ${r.servings}`, r.category, r.slowCooker && 'Slow cooker', lastHad(app.history.get(r.id))].filter(Boolean).join('. '), '.'),
    missingNote(app.missing(), r.id),
    onNext && h('div', { class: 'on-menu' }, 'In the next shop', edit && servingsChoice(app, sel, r.name, onAction)),
    on && weeksLeft(sel, app.shop.id) > 0 && h('div', { class: 'on-menu' }, 'Ready to cook'),
    // The recipe is always as written; only the shopping follows the menu.
    onNext && sel.servings !== r.servings && h('p', { class: 'hint' },
      `Shopping is for ${sel.servings}. The amounts here are for ${r.servings}.`),
    h('div', { class: 'actions' },
      canAdd && h('button', { class: 'primary',
        onClick: () => { onAction('plan', r.id, r.servings); onAction('closeRecipe'); } }, 'Add to next shop'),
      app.recipes.raw && h('button', { class: 'quiet', onClick: () => onAction('editRecipe', r.id) }, 'Edit'),
      h('button', { class: 'quiet', onClick: () => onAction('copyRecipe', r.id) }, 'Copy'),
      typeof navigator !== 'undefined' && navigator.share && h('button', { class: 'quiet', onClick: () => onAction('shareRecipe', r.id) }, 'Share'),
    ),
    app.ui.flash && h('p', { class: 'ok' }, app.ui.flash),
    r.sourceUrl && h('p', {}, h('a', { href: r.sourceUrl, target: '_blank', rel: 'noopener' }, 'See it on the website it came from')),
    keepAwake(app, onAction),
    recipeBody(app, r),
  );
}

/** Method steps, numbered; a "— heading" step starts a new numbered group. */
function methodList(method, at) {
  const groups = [];
  let n = 0;
  for (const step of method) {
    const m = String(step).match(/^—\s*(.+)$/);
    if (m) groups.push({ heading: m[1], steps: [] });
    else { if (!groups.length) groups.push({ heading: null, steps: [] }); groups.at(-1).steps.push([n++, step]); }
  }
  return h('div', {},
    h('h2', {}, 'Method'),
    h('p', { class: 'hint' }, 'Tap the step you are on to keep your place.'),
    groups.map((g) => [g.heading && h('h3', {}, g.heading), h('ol', { class: 'method' },
      g.steps.map(([i, t]) => h('li', {}, h('button', { dataset: { step: i }, onClick: () => at(i) }, t))))]),
  );
}

/**
 * Import from a website. A recipe site cannot be read from here directly (the
 * browser forbids it), so it arrives pasted: what the Grab Recipe bookmark
 * copies, or the whole page selected and copied. It then opens in the editor
 * as a new recipe, each website line beside the row it became, and nothing is
 * saved until Save.
 */
function importView(app, { onAction }) {
  const im = app.ui.importing;
  return h('section', {},
    h('div', { class: 'actions' }, h('button', { onClick: () => onAction('importCancel') }, 'All recipes')),
    h('h1', { class: 'recipe-name' }, 'Import a recipe from a website'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Open the recipe on its website.'),
      h('li', {}, 'Tap your ', h('strong', {}, '🛒 Grab Recipe'), ' bookmark — or, if you have not set one up, select the whole page and copy it.'),
      h('li', {}, 'Paste it below, then Continue.'),
    ),
    h('textarea', { rows: '8', placeholder: 'Paste here…', 'aria-label': 'Pasted recipe',
      onInput: (e) => { im.text = e.target.value; } }, im.text ?? ''),
    im.error && h('p', { class: 'warn-text' }, im.error),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onClick: () => onAction('importParse') }, 'Continue'),
      navigator.clipboard?.readText && h('button', { onClick: () => onAction('importPaste') }, 'Paste from clipboard'),
    ),
    h('details', { class: 'grab' },
      h('summary', {}, 'Set up the Grab Recipe bookmark'),
      h('p', { class: 'hint' },
        'Most recipe sites carry the recipe in a form this button can read, which gives a much cleaner import than a copied page. ',
        'It is the same button the earlier Fridge List app used; if you already have it, it works here too.'),
      h('p', {}, h('strong', {}, 'On a computer: '), 'show the bookmarks bar (Ctrl+Shift+B, or ⌘+Shift+B on a Mac) and drag this button onto it:'),
      h('p', {}, h('a', { class: 'bookmarklet', href: GRAB_RECIPE_BOOKMARKLET, onClick: (e) => e.preventDefault() }, '🛒 Grab Recipe')),
      h('p', {}, h('strong', {}, 'On a phone: '), 'bookmark any page, then edit that bookmark: name it Grab Recipe and replace its address with the code copied here.'),
      h('div', { class: 'actions' }, h('button', { onClick: () => onAction('copyGrabCode') }, 'Copy the bookmark code')),
      app.ui.flash && h('p', { class: 'ok' }, app.ui.flash),
    ),
  );
}
