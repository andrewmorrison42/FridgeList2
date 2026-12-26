import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { initialsFor, personIn } from '../src/core/initials.js';

const labels = (...names) => Object.fromEntries(initialsFor(names));

describe('the letter for each person', () => {
  it('is the first letter of whoever the phone belongs to', () => {
    expect(personIn("Dad's phone")).toBe('Dad');
    expect(personIn('Greta iPhone')).toBe('Greta');
    expect(personIn('My phone')).toBe('My phone');       // nothing left to go on
    expect(labels("Dad’s phone", 'greta', 'Theo iPad')).toEqual({ 'Dad’s phone': 'D', greta: 'G', 'Theo iPad': 'T' });
  });

  it('is two letters for both where one would be read as either', () => {
    expect(labels('Andy', 'Abby', 'Greta')).toEqual({ Andy: 'An', Abby: 'Ab', Greta: 'G' });
    expect(labels('Mark', 'Mary')).toEqual({ Mark: 'Mk', Mary: 'My' });
  });

  it('falls back to a number when the names cannot be told apart', () => {
    expect(labels('Sam', "Sam's phone")).toEqual({ Sam: 'S1', "Sam's phone": 'S2' });
  });

  it('never gives a number that spells somebody else', () => {
    // Found by the test below: both came out as C1.
    expect(new Set(initialsFor(['c', 'c1']).values()).size).toBe(2);
  });

  it('is short, never shared, and the same whatever order the names come in', () => {
    fc.assert(fc.property(fc.uniqueArray(fc.string({ minLength: 1, maxLength: 12 }).filter((s) => /[a-z]/i.test(s)), { maxLength: 6 }), (names) => {
      const a = initialsFor(names);
      expect([...initialsFor([...names].reverse())].sort()).toEqual([...a].sort());
      expect(new Set(a.values()).size).toBe(names.length);
      for (const label of a.values()) expect([...label].length).toBeLessThanOrEqual(2);
    }));
  });
});
