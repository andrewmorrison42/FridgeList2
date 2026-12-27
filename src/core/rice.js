// Rice, measured in cups. As listed and agreed on 27 Dec 2026; core/counted.js
// applies it, once, from Setup, with the other corrections.
//
// A level Australian cup holds about 200 g of uncooked rice, so that is the
// basis here and for any rice measured in cups from now on (units.js,
// cupGrams), not the 250 g used as a rough guide for everything else.
//
//   [recipe id, ingredient, the grams it held, cups]

export const IN_CUPS = [
  ['fast-asian-fish', 'Rice: white', 100, '½'],
  ['ginger-and-soy-pork-stirfry', 'Rice: white', 100, '½'],
  ['prawn-curry', 'Rice: white', 100, '½'],
  ['sweet-potato-chickpea-spinach-curry', 'Rice: white', 100, '½'],
  ['steak-diane-stir-fry', 'Rice: brown', 100, '½'],
  ['crispy-japanese-sushi-salmon-patties', 'Rice: sushi', 110, '½'],
  ['chicken-adobo', 'Rice: white', 150, '¾'],
  ['green-fish-curry', 'Rice: white', 150, '¾'],
  ['butter-chicken', 'Rice: white', 200, '1'],
  ['curried-sausages', 'Rice: white', 200, '1'],
  ['sweet-plum-and-five-spice-pork', 'Rice: white', 200, '1'],
  ['sticky-poached-asian-chicken', 'Rice: white', 200, '1'],
  ['coconut-popcorn-pork', 'Rice: white', 200, '1'],
  ['sweet-and-sticky-vegemite-chicken', 'Rice: white', 200, '1'],
  ['slow-cooker-sticky-cashew-nut-chicken', 'Rice: white', 200, '1'],
  ['slow-cooker-satay-pork', 'Rice: white', 200, '1'],
  ['baked-bolognese-risotto', 'Rice: arborio', 200, '1'],
  ['smoked-chicken-risotto', 'Rice: arborio', 250, '1 ¼'],
  ['pork-jambalaya', 'Rice: white', 300, '1 ½'],
  ['easy-korean-fried-cauliflower', 'Rice: white', 300, '1 ½'],
  ['slow-cooker-chicken-korma', 'Rice: white', 300, '1 ½'],
  ['risotto-with-bacon-peas', 'Rice: arborio', 300, '1 ½'],
  ['jamie-oliver-kedgerie', 'Rice: brown', 300, '1 ½'],
  ['caramel-tamarind-salmon', 'Rice: white', 320, '1 ⅔'],
  ['chicken-and-sundried-tomato-risotto', 'Rice: arborio', 400, '2'],
  ['pork-katsudon', 'Rice: sushi', 430, '2'],
  // Weights of cooked rice from a packet, as the methods show: about a third as
  // much uncooked.
  ['easy-cheesy-mushroom-arancini', 'Rice: white', 450, '¾', 'uncooked, so cook it first'],
  ['south-indian-bowl', 'Rice: brown', 500, '¾', 'uncooked, so cook it first'],
  ['cambodian-coconut-beef-curry', 'Rice: brown', 300, '½', 'uncooked, so cook it first'],
];

/** Down as rice, but the method cooks risoni, which is pasta. */
export const NOT_RICE = [
  { recipe: 'oven-baked-sausages-cherry-tomatoes', name: 'Rice: arborio', was: 375, to: { name: 'Pasta', quantity: 375, unit: 'g', said: 'risoni' } },
];

/** A weight written into a method, changed with the line it belongs to. */
export const IN_METHOD = { 'risotto-with-bacon-peas': ['300g risotto rice', '1 ½ cup risotto rice'] };

/**
 * Served beside the dish, and less than ¼ cup uncooked each: [recipe id, cups
 * it has, cups at ¼ cup each]. Offered, not changed. The recipes these came
 * from give no amount, only "steamed rice, to serve".
 */
export const MORE = [
  ['sweet-potato-chickpea-spinach-curry', '½', '1 ½'],
  ['fast-asian-fish', '½', '1'],
  ['ginger-and-soy-pork-stirfry', '½', '1'],
  ['steak-diane-stir-fry', '½', '1'],
  ['prawn-curry', '½', '1'],
  ['thai-chicken-mince', '1', '1 ½'],
  ['slow-cooker-satay-pork', '1', '1 ½'],
  ['chicken-adobo', '¾', '1'],
  ['green-fish-curry', '¾', '1'],
];

/**
 * Recipes saved as feeding more than they do, agreed 27 Dec 2026: [recipe id,
 * serves now, serves, cups of rice for that many, cups it may have had]. The
 * korma has the chicken for four and the cashew chicken's original serves eight.
 * The salmon's says eight, from 500 g, as one dish of several; here it is dinner.
 */
export const SERVES = [
  ['slow-cooker-chicken-korma', 8, 4, '1 ½', ['1 ½']],
  ['slow-cooker-sticky-cashew-nut-chicken', 12, 8, '2', ['1', '3']],
  ['caramel-tamarind-salmon', 8, 4, '1', ['1 ⅔', '2']],
];
