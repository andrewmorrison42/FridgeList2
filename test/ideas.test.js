import { describe, it, expect } from 'vitest';
import { dinnerIdeas } from '../src/ui/views.js';

const NOW = Date.parse('2026-12-31T00:00:00Z');
const ago = (days) => new Date(NOW - days * 86400000).toISOString();
const book = new Map([['stew', 'Meat (Red)'], ['curry', 'Vegetable'], ['fish', 'Seafood'], ['pie', 'Meat (White)'], ['cake', 'Dessert']]
  .map(([id, category]) => [id, { id, name: id, category }]));

describe('dinner ideas on Plan', () => {
  it('puts what has not been had for longest first, and what was had lately last', () => {
    const history = new Map([['stew', ago(30)], ['curry', ago(90)], ['fish', ago(3)]]);
    expect(dinnerIdeas(book, history, NOW).map((r) => r.id)).toEqual(['curry', 'stew', 'pie', 'fish']);
  });
  it('offers dinners only, in an order that holds for the week', () => {
    const ids = (now) => dinnerIdeas(book, new Map(), now).map((r) => r.id);
    expect(ids(NOW)).toHaveLength(4);
    expect(ids(NOW)).not.toContain('cake');
    expect(ids(NOW)).toEqual(ids(NOW + 3600000));
  });
});
