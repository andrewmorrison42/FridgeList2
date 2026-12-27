// Corrections made without checking the household's recipe wiki, put right from
// it. Agreed 27 Dec 2026, after the wiki of March 2021 was read beside them.
//
// Each finds its line as it was before any correction (`was`, measured as
// `used`), or as the first correction left it (`left`), and leaves alone a line
// somebody has changed since.
//
//   to.measure   a cook's measure, for a food bought by weight
//   to.said      what else the wiki says of it, for the note

const SPICE = { unit: 'g', category: 'Pantry', aisle: 'Spices' };
const PACKS = { name: 'Microwave rice (pack)', quantity: 2, unit: 'qty', used: '2 x 250 g', category: 'Pantry', aisle: 'Rice/pasta' };

export const FROM_WIKI = [
  // "3 teaspoons dried garlic", "3 teaspoons dried thyme leaves": both had gone in as fresh.
  { recipe: 'slow-cooked-beef-in-beer', name: 'Garlic', was: 15, used: '3 tsp', left: 3,
    to: { ...SPICE, name: 'Garlic (dried)', measure: ['3', 'tsp'] } },
  { recipe: 'slow-cooked-beef-in-beer', name: 'Thyme', was: 15, used: '3 tsp', left: 1,
    to: { ...SPICE, name: 'Thyme (dried)', measure: ['3', 'tsp'] } },
  // "800g can sliced mango, drained"
  { recipe: 'mango-ice-cream', name: 'Mango', was: 800, used: '800 g', left: 3,
    to: { name: 'Mango (tin)', quantity: 1, unit: 'qty', used: '800 g', said: 'sliced, drained', category: 'Pantry', aisle: 'Tins - fruit' } },
  // "400 g packet digestive biscuits"
  { recipe: 'no-bake-honey-ginger-jumble-slice', name: 'Malt biscuits (pack)', was: 400, used: '400 g', left: 2,
    to: { quantity: 1, used: '400 g' } },
  // "150g cardamom seeds"
  { recipe: 'chai', name: 'Cardamom pods', was: 150, used: '150 g', left: 1,
    to: { ...SPICE, name: 'Cardamom (seeds)', quantity: 150 } },
  // "125g cherry tomatoes, halved"
  { recipe: 'pasta-salad', name: 'Tomatoes', was: 125, used: '125 g', left: 1,
    to: { name: 'Cherry tomatoes', quantity: 125, unit: 'g' } },
  // "2 x 250g pkts quinoa and brown microwave rice"
  { recipe: 'south-indian-bowl', name: 'Rice: brown', was: 500, cups: '¾', note: 'uncooked, so cook it first',
    to: { ...PACKS, said: 'quinoa and brown rice' } },
  // "2 x 250g pkt microwave 7 ancient grains rice"
  { recipe: 'cambodian-coconut-beef-curry', name: 'Rice: brown', was: 300, cups: '½', note: 'uncooked, so cook it first',
    to: { ...PACKS, said: '7 ancient grains' } },
];
