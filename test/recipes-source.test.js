// The recipe file is written by two apps. These check the save path: a save
// applies its one edit to the file as it is now, never to the copy the editor
// opened on, and never writes over a change it has not seen.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRecipeSource, createMemoryFiles, CONFLICT } from '../src/data/recipes.js';
import { recipeToDraft } from '../src/core/recipes-format.js';

const seedText = readFileSync(new URL('../data/recipes-data.reviewed.json', import.meta.url), 'utf8');
const PATH = '/FridgeList/recipes-data.json';
const memCache = () => { const m = new Map(); return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); } }; };
const recipe = (text, id) => JSON.parse(text).recipes.find((r) => r.id === id);

async function setup(initial = { [PATH]: seedText }) {
  const file = createMemoryFiles(initial);
  let t = 0;
  const src = createRecipeSource({ file, path: PATH, cache: memCache(), fetchSeed: async () => seedText, now: () => (t += 60000) });
  await src.init();
  await src.refresh({ force: true });
  return { file, src };
}

/** The earlier app changing another recipe, written whole. */
function otherAppEdits(file, id, notes) {
  const s = JSON.parse(file.files.get(PATH).content);
  s.recipes.find((r) => r.id === id).notes = notes;
  file.overwrite(PATH, JSON.stringify(s));
}

describe('recipe file', () => {
  it('reads the file and builds the library from it', async () => {
    const { src } = await setup();
    expect(src.status()).toMatchObject({ state: 'ok', recipes: 638 });
    expect(src.library.recipes.get('mushroom-risotto').name).toBe('Mushroom Risotto');
  });

  it('before the first read, the library is empty rather than missing', async () => {
    // A phone connecting for the first time has no saved copy yet. Every
    // screen draws from the library, so "none yet" must still be a library.
    const file = createMemoryFiles({ [PATH]: seedText });
    const src = createRecipeSource({ file, path: PATH, cache: memCache(), fetchSeed: async () => seedText });
    await src.init();
    expect(src.library.recipes.size).toBe(0);
    expect(src.library.ingredients.size).toBe(0);
    await src.refresh({ force: true });
    expect(src.library.recipes.size).toBe(638);
  });

  it('keeps an edit the other app made to a different recipe while the editor was open', async () => {
    const { file, src } = await setup();
    const draft = recipeToDraft(src.raw, 'mushroom-risotto');
    draft.notes = 'ours';
    otherAppEdits(file, 'pumpkin-and-bean-curry', 'theirs');   // after we opened, before we saved

    expect(await src.save(draft)).toEqual({ recipeId: 'mushroom-risotto' });
    const now = file.files.get(PATH).content;
    expect(recipe(now, 'mushroom-risotto').notes).toBe('ours');
    expect(recipe(now, 'pumpkin-and-bean-curry').notes).toBe('theirs');
  });

  it('goes round again when the file changes between its read and its write', async () => {
    const { file, src } = await setup();
    const put = file.put.bind(file);
    let raced = false;
    file.put = async (...args) => {
      if (!raced) { raced = true; otherAppEdits(file, 'pumpkin-and-bean-curry', 'theirs'); }
      return put(...args);
    };
    const draft = recipeToDraft(src.raw, 'mushroom-risotto');
    draft.notes = 'ours';
    expect(await src.save(draft)).toEqual({ recipeId: 'mushroom-risotto' });
    const now = file.files.get(PATH).content;
    expect(recipe(now, 'mushroom-risotto').notes).toBe('ours');
    expect(recipe(now, 'pumpkin-and-bean-curry').notes).toBe('theirs');
  });

  it('refuses, and writes nothing, when the other app changed the same recipe', async () => {
    const { file, src } = await setup();
    const draft = recipeToDraft(src.raw, 'mushroom-risotto');
    draft.notes = 'ours';
    otherAppEdits(file, 'mushroom-risotto', 'theirs');
    const before = file.files.get(PATH);

    expect(await src.save(draft)).toEqual({ conflict: true });
    expect(file.files.get(PATH)).toBe(before);
    // And the device now shows their version, to edit again from.
    expect(src.raw.recipes.find((r) => r.id === 'mushroom-risotto').notes).toBe('theirs');
  });

  it('picks up the other app\'s changes on the next check', async () => {
    const { file, src } = await setup();
    otherAppEdits(file, 'mushroom-risotto', 'theirs');
    await src.refresh({ force: true });
    expect(src.library.recipes.get('mushroom-risotto').notes).toBe('theirs');
  });

  it('works from the cached copy when OneDrive cannot be reached', async () => {
    const { file, src } = await setup();
    file.stat = async () => { throw new Error('offline'); };
    await src.refresh({ force: true });
    expect(src.status()).toMatchObject({ state: 'error', recipes: 638 });
    expect(src.library.recipes.size).toBe(638);
  });

  it('says a missing file is missing, and starting one never overwrites an existing file', async () => {
    const { file, src } = await setup({});
    expect(src.status().state).toBe('missing');
    // Someone else creates it first.
    file.overwrite(PATH, JSON.stringify({ recipes: [], ingredients: [] }));
    await src.createFromSeed();
    expect(JSON.parse(file.files.get(PATH).content).recipes).toHaveLength(0);
    expect(src.status()).toMatchObject({ state: 'ok', recipes: 0 });
  });

  it('memory files honour If-Match and If-None-Match', async () => {
    const file = createMemoryFiles({ '/a': 'x' });
    expect(await file.put('/a', 'y', { ifMatch: 'nope' })).toBe(CONFLICT);
    expect(await file.put('/a', 'y', { ifNoneMatch: '*' })).toBe(CONFLICT);
    expect(await file.put('/a', 'y', { ifMatch: 'v0' })).toEqual({ etag: 'v1' });
  });

  it('without OneDrive, edits a local copy started from the seed', async () => {
    const src = createRecipeSource({ file: null, cache: memCache(), fetchSeed: async () => seedText });
    await src.init();
    const draft = recipeToDraft(src.raw, 'mushroom-risotto');
    draft.notes = 'ours';
    await src.save(draft);
    expect(src.library.recipes.get('mushroom-risotto').notes).toBe('ours');
  });
});

describe('a copy kept before a big change', () => {
  const DAY = new Date(2026, 11, 27, 16, 47).getTime();
  const COPY = '/FridgeList/backup/recipes-data 2026-12-27.json';
  const rename = (src) => { const next = structuredClone(src); next.recipes[0].name = 'Renamed'; return { source: next, changed: 1 }; };
  async function book(wrap = (f) => f) {
    const file = createMemoryFiles({ [PATH]: seedText });
    const src = createRecipeSource({ file: wrap(file), path: PATH, cache: memCache(), fetchSeed: async () => seedText, now: () => DAY });
    await src.init();
    await src.refresh({ force: true });
    return { file, src };
  }

  it('is saved beside the recipe file, dated, exactly as the file was', async () => {
    const { file, src } = await book();
    const out = await src.update(rename, { backup: true });
    expect(out).toMatchObject({ changed: 1, backup: 'backup/recipes-data 2026-12-27.json' });
    expect(file.files.get(COPY).content).toBe(seedText);
    expect(recipe(file.files.get(PATH).content, JSON.parse(seedText).recipes[0].id).name).toBe('Renamed');
  });

  it('never replaces an earlier copy from the same day; an identical one is enough', async () => {
    const { file, src } = await book();
    file.overwrite(COPY, 'an earlier copy');
    expect((await src.update(rename, { backup: true })).backup).toBe('backup/recipes-data 2026-12-27 (2).json');
    expect(file.files.get(COPY).content).toBe('an earlier copy');
    const again = await book();
    again.file.overwrite(COPY, seedText);
    expect((await again.src.update(rename, { backup: true })).backup).toBe('backup/recipes-data 2026-12-27.json');
    expect([...again.file.files.keys()]).toHaveLength(2);
  });

  it('comes first: if it cannot be saved, or does not read back the same, nothing is changed', async () => {
    const broken = [
      { putBeside: async () => { throw new Error('no signal'); } },
      { readBeside: async () => 'half of it' },
      { readBeside: async () => null },
    ];
    for (const fault of broken) {
      const { file, src } = await book((f) => ({ ...f, ...fault }));
      await expect(src.update(rename, { backup: true })).rejects.toThrow(/copy/);
      expect(file.files.get(PATH).content).toBe(seedText);
    }
  });

  it('is of the file actually replaced, when someone saves in between', async () => {
    const { file, src } = await book((f) => {
      let first = true;
      return { ...f, put: async (...a) => {
        if (first) { first = false; otherAppEdits(f, 'fish-laksa', 'extra lime'); return CONFLICT; }
        return f.put(...a);
      } };
    });
    const out = await src.update(rename, { backup: true });
    const copy = file.files.get(`/FridgeList/${out.backup}`).content;
    expect(recipe(copy, 'fish-laksa').notes).toBe('extra lime');
    expect(recipe(file.files.get(PATH).content, 'fish-laksa').notes).toBe('extra lime');
  });

  it('is not made when there is nothing to change', async () => {
    const { file, src } = await book();
    await src.update((s) => ({ source: s, unchanged: true }), { backup: true });
    expect([...file.files.keys()]).toEqual([PATH]);
  });
});
