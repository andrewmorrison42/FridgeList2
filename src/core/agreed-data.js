// What the household decided on 27 Dec 2026, recipe by recipe, after its recipes
// were compared with the recipe wiki of March 2021 and the menu planning database
// of June 2022. Data only: agreed.js reads it.
//
// A line is [food, amount, note, weight to buy]. The weight is there only where
// a cup of the food is not bought at the usual 250 g.
//
//   was, now      this line becomes that one, if it is still as it was
//   now, at       a line to add, and where; section only when not the one above
//   was           a line to take out
//   nth           the second of two lines that say the same is 1
//   serves, page  [from, to]
//   method        the first step it has now; the new one is in METHODS

export const DECIDED = '2026-12-27';

export const NEW_FOODS = [
  { name: 'Tea (loose leaf)', shoppingUnit: 'g', aisle: 'Beverage', shoppingCategory: 'Pantry' },
  { name: 'Shortening', shoppingUnit: 'g', aisle: 'Baking', shoppingCategory: 'Pantry' },
  { name: 'Nutritional yeast', shoppingUnit: 'g', aisle: 'Baking', shoppingCategory: 'Pantry' },
];

export const CHANGES = {
  'slow-cooker-chicken-diane-drumsticks': [
    { was: ['Chicken (drumsticks)', '8 g'], now: ['Chicken (drumsticks)', '1000 g', '8 drumsticks'] },
  ],
  'vietnamese-chicken-curry': [
    { was: ['Chicken (drumsticks)', '8 g'], now: ['Chicken (drumsticks)', '800 g', '8 drumsticks'] },
    { was: ['Lemon (fresh)', '1'], now: ['Lemongrass', '2', 'stalks, bruised, pale part finely chopped'] },
  ],
  'yoghurt-marinated-lamb-cutlets': [
    { was: ['Lamb cutlets', '8 g'], now: ['Lamb cutlets', '800 g', '8 cutlets'] },
  ],
  'spicy-prawn-cocktail': [
    { was: ['Prawns', '32 g'], now: ['Prawns', '400 g', '32 prawns, cooked and peeled'] },
  ],
  'pasta-puttanesca': [
    { was: ['Olives', '12 g'], now: ['Olives', '120 g', '12 stuffed olives, sliced'] },
  ],
  'gherkin-dip': [
    { was: ['Gherkin', '6 g'], now: ['Gherkin', '200 g', '6 gherkins, grated'] },
  ],
  'winter-vegetable-tagine': [
    { was: ['Dates', '8 g'], now: ['Dates', '50 g', '8 dates, pitted'] },
    { was: ['Almonds (flaked)', '½ cup'], now: ['Almonds (flaked)', '½ cup', '', 40] },
  ],
  'reuben-sandwich': [
    { was: ['Cheese: Cheddar', '6 g'], now: ['Cheese: Cheddar', '10 g', 'use 6 slices'] },
  ],
  'thai-chicken-mince': [
    { was: ['Coriander (leaves)', '1 g'], now: ['Coriander (leaves)', '50 g', '1 bunch'] },
  ],
  'one-pan-beef-and-maple-sweet-potato-hash': [
    { was: ['Coriander (leaves)', '0.5 g'], now: ['Coriander (leaves)', '50 g', '½ bunch'] },
  ],
  'jamie-oliver-kedgerie': [
    { was: ['Coriander (leaves)', '0.5 g'], now: ['Coriander (leaves)', '15 g', '½ bunch'] },
  ],
  'massaman-curry-paste': [
    { was: ['Coriander (leaves)', '0.5 g'], now: ['Coriander (leaves)', '10 g', '½ bunch'] },
    { serves: [16, 8] },
  ],
  'dal-nirvana': [
    { was: ['Coriander (leaves)', '0.25 g'], now: ['Coriander (leaves)', '5 g', '¼ bunch'] },
  ],
  'easy-cheesy-mushroom-arancini': [
    { was: ['Parsley', '1 g'], now: ['Parsley', '50 g', '1 bunch, finely chopped'] },
  ],
  'french-toast-bake': [
    { was: ['bread slices', '1'], now: ['bread (loaf)', '1', 'thick sliced'] },
  ],
  'cheesy-wonton-crisps': [
    { was: ['Wonton wrappers', '0.5'], now: ['Wonton wrappers', '20', 'half a 270 g packet'] },
  ],
  'christmas-turkey': [
    { was: ['Garlic', '1'], now: ['Garlic', '20', '1 bulb'] },
  ],
  'asian-glazed-pork-with-quick-pickle': [
    { was: ['Radish', '0.5'], now: ['Radish', '5', '½ bunch, trimmed'] },
  ],
  'steak-diane-stir-fry': [
    { was: ['Stock: beef', '1 mL'], now: ['Stock: beef', '100 mL', '1 stock cube'] },
  ],
  'crispy-honey-chilli-beef': [
    { was: ['Honey', '1/3 mL'], now: ['Honey', '⅓ cup'] },
    { now: ['Soy sauce', '1 tsp', 'dark'], at: 6 },
  ],
  'onion-tart': [
    { was: ['Butter', '75 g'], now: ['Butter', '125 g', 'for the pastry, chilled and diced'] },
    { now: ['Butter', '75 g', 'for the filling'], at: 3 },
    { now: ['Flour (Plain)', '30 g', 'for the filling'], at: 5 },
  ],
  'whole-orange-cake': [
    { was: ['Butter', '10 g'], now: ['Butter', '125 g', 'for the cake, melted'] },
    { now: ['Butter', '10 g', 'for the icing'], at: 8 },
  ],
  'sticky-date-pudding': [
    { was: ['Butter', '60 g'], now: ['Butter', '125 g', 'for the pudding, softened'] },
    { now: ['Butter', '60 g', 'for the sauce'], at: 3 },
    { was: ['Sugar (brown)', '1 cup'], now: ['Sugar (brown)', '1 cup', 'for the pudding'] },
    { now: ['Sugar (brown)', '1 cup', 'for the sauce'], at: 5 },
    { now: ['Vanilla essence', '½ tsp', 'for the sauce'], at: 10 },
  ],
  'vanilla-slice': [
    { was: ['Butter', '10 g'], now: ['Butter', '60 g', 'for the custard, chopped'] },
    { now: ['Butter', '10 g', 'for the icing, melted'], at: 10 },
  ],
  'chicken-liver-pate': [
    { was: ['Butter', '200 g'], now: ['Butter', '200 g', 'for the pate'] },
    { now: ['Butter', '80 g', 'to finish'], at: 2 },
  ],
  'cinnamon-scrolls': [
    { was: ['Butter', '3 TBsp'], now: ['Butter', '3 TBsp', 'for the dough'] },
    { now: ['Butter', '3 TBsp', 'for the filling, melted'], at: 6 },
  ],
  'beesting-cake': [
    { was: ['Butter', '3 TBsp'], now: ['Butter', '3 TBsp', 'for the dough'] },
    { now: ['Butter', '3 TBsp', 'for the topping'], at: 5 },
    { now: ['Milk', '1 TBsp', 'for the topping'], at: 7 },
    { now: ['Sugar (white)', '1 TBsp', 'for the custard'], at: 11 },
    { now: ['Almond essence', '1 tsp'], at: 16 },
  ],
  'golden-syrup-dumplings': [
    { was: ['Butter', '1 TBsp'], now: ['Butter', '1 TBsp', 'for the dumplings'] },
    { now: ['Butter', '1 TBsp', 'for the syrup'], at: 4 },
  ],
  'eclairs': [
    { was: ['Sugar (white)', '20 g'], now: ['Sugar (white)', '20 g', 'for the pastry'] },
    { now: ['Sugar (white)', '75 g', 'for the filling'], at: 7 },
    { was: ['Flour (Plain)', '120 g'], now: ['Flour (Plain)', '120 g', 'for the pastry'] },
    { now: ['Flour (Plain)', '50 g', 'for the filling'], at: 7 },
    { was: ['Eggs (whole)', '1'], now: ['Eggs (whole)', '4', 'for the pastry, beaten'] },
    { now: ['Eggs (whole)', '1', 'for the filling'], at: 9 },
  ],
  'spinach-and-ricotta-ravioli': [
    { now: ['Flour (Plain)', '250 g', 'wheat flour'], at: 1 },
  ],
  'cherry-bakewell-slice': [
    { was: ['Eggs (whole)', '3'], now: ['Eggs (whole)', '1', 'for the base, lightly beaten'] },
    { now: ['Eggs (whole)', '3', 'for the topping'], at: 4, section: 'Topping' },
    { now: ['Flour (Plain)', '2 TBsp'], at: 13 },
  ],
  'ginger-beer': [
    { was: ['Lemon (fresh)', '2'], now: ['Lemon (fresh)', '2', 'for the plant'] },
    { now: ['Lemon (fresh)', '4', 'for the beer, 1 cup juice'], at: 2 },
    { was: ['Sugar (white)', '32 tsp'], now: ['Sugar (white)', '32 tsp', 'for the plant'] },
    { now: ['Sugar (white)', '4 cup', 'for the beer'], at: 4 },
  ],
  'sponge-with-three-milks': [
    { was: ['Sugar (white)', '1 cup'], now: ['Sugar (white)', '1 cup', 'for the sponge'] },
    { now: ['Sugar (white)', '1 cup', 'for the icing'], at: 9 },
  ],
  'ginger-ice-cream-with-mango': [
    { was: ['Sugar (white)', '¾ cup'], now: ['Sugar (white)', '¾ cup', 'for the ice cream'] },
    { now: ['Sugar (white)', '½ cup', 'for the mango'], at: 5 },
  ],
  'coconut-and-passionfruit-self-saucing-pudding': [
    { was: ['Sugar (white)', '½ cup'], now: ['Sugar (white)', '½ cup', 'for the pudding'] },
    { now: ['Sugar (white)', '½ cup', 'for the sauce'], at: 6 },
  ],
  'steamed-pork-buns': [
    { was: ['Sugar (white)', '2 tsp'], now: ['Sugar (white)', '2 tsp', 'for the dough'] },
    { now: ['Sugar (white)', '¼ cup', 'for the sauce'], at: 5 },
  ],
  'cherry-ripe-slice': [
    { was: ['Coconut (desicated)', '¾ cup'], now: ['Coconut (desicated)', '¾ cup', 'for the base'] },
    { now: ['Coconut (desicated)', '1 ½ cup', 'for the filling'], at: 8 },
    { was: ['Condensed milk', '0.5'], now: ['Condensed milk', '0.5', 'for the base'] },
    { now: ['Condensed milk', '0.5', 'for the filling'], at: 6 },
    { now: ['Butter', '1 tsp', 'for the chocolate'], at: 11 },
  ],
  'healthy-caramel-slice': [
    { was: ['Dates', '1 cup'], now: ['Dates', '1 cup', 'for the base'] },
    { now: ['Dates', '1 cup', 'for the top'], at: 4 },
  ],
  'golden-syrup-anzac-cheesecake': [
    { was: ['Golden syrup', '¼ cup'], now: ['Golden syrup', '⅓ cup'] },
    { now: ['Golden syrup', '¼ cup', 'for the base'], at: 4 },
    { was: ['Sugar (brown)', '⅓ cup'], now: ['Sugar (brown)', '¼ cup'] },
    { now: ['Sugar (brown)', '⅓ cup', 'for the base'], at: 4 },
  ],
  'frangipani-pie': [
    { was: ['Cornflour', '¼ cup'], now: ['Cornflour', '¼ cup', 'for the pineapple'] },
    { now: ['Cornflour', '¼ cup', 'for the coconut cream'], at: 4 },
    { now: ['Tart Shell', '1', 'cooked'], at: 0 },
  ],
  'trail-mix': [
    { was: ['Split peas', '½ cup'], now: ['Split peas', '½ cup', 'yellow'] },
    { now: ['Split peas', '½ cup', 'green'], at: 1 },
  ],
  'fruit-and-chocolate-ices': [
    { was: ['Honey', '2 TBsp'], now: ['Honey', '2 TBsp', 'for the berry ices'] },
    { now: ['Honey', '2 TBsp', 'for the chocolate ices'], at: 9 },
  ],
  'custard-kisses': [
    { was: ['Custard powder', '3 TBsp'], now: ['Custard powder', '3 TBsp', 'for the biscuits'] },
    { now: ['Custard powder', '1 TBsp', 'for the icing'], at: 5 },
    { now: ['Butter', '½ TBsp', 'for the icing'], at: 5 },
    { now: ['Eggs (whole)', '1'], at: 4 },
  ],
  'fried-rice': [
    { was: ['Soy sauce', '1 tsp'], now: ['Soy sauce', '1 tsp', 'for the eggs'] },
    { now: ['Soy sauce', '1 TBsp', 'to finish'], at: 3 },
    { was: ['Rice: white', '2 cup'], now: ['Rice: white', '2 cup', 'cooked. Start with about ⅔ cup uncooked', 500] },
  ],
  'ginger-beef-stirfry': [
    { now: ['Soy sauce', '2 tsp'], at: 3 },
    { was: ['Oil: olive', '1 TBsp'], now: ['Oil: olive', '1 TBsp', 'for the sauce'] },
    { now: ['Oil: olive', '2 TBsp', 'for frying'], at: 5 },
  ],
  'nam-prik-pao': [
    { was: ['Fish sauce', '2 TBsp'], now: ['Fish sauce', '4 TBsp', 'to marinate the fish'] },
    { now: ['Fish sauce', '2 TBsp', 'for the coriander sauce'], at: 8 },
    { was: ['Fish: White', '300 g'], now: ['Fish: White', '300 g', '2 small fish'] },
    { was: ['Coriander (leaves)', '½ cup'], now: ['Coriander (leaves)', '½ cup', '', 20] },
  ],
  'chinese-prawn-purses': [
    { was: ['Coriander (leaves)', '2 TBsp'], now: ['Coriander (leaves)', '2 TBsp', 'for the purses, finely chopped'] },
    { now: ['Coriander (leaves)', '2 TBsp', 'for the dipping sauce, finely chopped'], at: 10 },
    { was: ['Oil: sesame', '1 tsp'], now: ['Oil: sesame', '1 tsp', 'for the purses'] },
    { now: ['Oil: sesame', '2 tsp', 'for the dipping sauce'], at: 12 },
  ],
  'crispy-japanese-sushi-salmon-patties': [
    { was: ['Mayonnaise', '1 TBsp'], now: ['Mayonnaise', '1 TBsp', 'for the patties'] },
    { now: ['Mayonnaise', '⅓ cup', 'for the wasabi mayonnaise'], at: 10 },
  ],
  'slow-cooker-sticky-cashew-nut-chicken': [
    { was: ['Soy sauce', '1 TBsp'], now: ['Soy sauce', '2 TBsp', 'light'] },
    { now: ['Soy sauce', '1 TBsp', 'dark'], at: 3 },
    { serves: [8, 12] },
  ],
  'easy-skillet-french-style-chicken': [
    { now: ['Stock: chicken', '1 cup', 'extra, or dry white wine'], at: 11 },
  ],
  'south-indian-bowl': [
    { was: ['Oil: vegetable', '1 TBsp'], now: ['Oil: vegetable', '1 TBsp', 'for the cauliflower'] },
    { now: ['Oil: vegetable', '1 TBsp', 'for the onion'], at: 5 },
  ],
  'french-onion-beef-stew': [
    { was: ['Flour (Plain)', '⅓ cup'], now: ['Flour (Plain)', '2 TBsp', 'for the beef'] },
    { now: ['Flour (Plain)', '⅓ cup', 'to thicken at the end'], at: 11 },
  ],
  'chorizo-meatballs': [
    { was: ['Paprika', '2 tsp'], now: ['Paprika', '2 tsp', 'smoked'] },
    { now: ['Paprika', '2 tsp', 'mild'], at: 4 },
    { was: ['Chorizo', '150 g'], now: ['Chorizo', '240 g', '2 chorizo'] },
  ],
  'smoked-maple-and-barbecue-chicken-wings': [
    { was: ['Chives', '1 TBsp'], now: ['Chives', '1 TBsp', 'for the wings, chopped'] },
    { now: ['Chives', '2 TBsp', 'for the sour cream, finely chopped'], at: 8 },
  ],
  'louise-cake': [
    { now: ['Vanilla essence', '1 tsp'], at: 10 },
  ],
  'rice-pudding': [
    { now: ['Sugar (white)', '1 TBsp', 'extra'], at: 4 },
  ],
  'french-rissoles': [
    { now: ['Sage', '1 TBsp', 'finely chopped'], at: 2 },
  ],
  'kfc-secret-recipe': [
    { now: ['Pepper', '3 TBsp', 'white'], at: 8 },
    { serves: [6, 5] },
  ],
  'no-bake-honey-ginger-jumble-slice': [
    { now: ['Butter', '2 tsp', 'for the icing'], at: 9 },
    { now: ['Coconut (desicated)', '2 TBsp', 'for the top'], at: 10 },
    { now: ['Sugar (icing)', '1 ½ cup', 'for the icing'], at: 11 },
    { now: ['Milk', '2 TBsp', 'for the icing'], at: 12 },
    { was: ['Mixed fruit', '1 tsp'], now: ['Mixed spice', '1 tsp'] },
  ],
  'mexican-pulled-pork': [
    { was: ['Coriander (leaves)', '2 tsp'], now: ['Coriander (leaves)', '1 cup', 'fresh', 50] },
    { was: ['Cheese: Cheddar', '2 ½ cup'], now: ['Cheese: Cheddar', '2 ½ cup', '', 300] },
  ],
  'spiced-pork-mince-with-golden-tofu': [
    { was: ['Coriander (leaves)', '1 tsp'], now: ['Coriander (leaves)', '1 cup', 'fresh', 50] },
  ],
  'lamb-and-apricot-tagine': [
    { was: ['Coriander (leaves)', '2 tsp'], now: ['Coriander (leaves)', '½ cup', 'fresh', 30] },
    { was: ['Lamb chops', '800 g'], now: ['Lamb chops', '1400 g', '8 forequarter chops'] },
  ],
  'lamb-and-sweet-potato-casserole': [
    { was: ['Coriander (leaves)', '1 TBsp'], now: ['Coriander (leaves)', '⅓ cup', 'fresh', 50] },
  ],
  'pumpkin-chickpea-samosas': [
    { was: ['Coriander (leaves)', '½ tsp'], now: ['Coriander (leaves)', '¼ cup', 'fresh', 50] },
    { now: ['Coriander (ground)', '½ tsp'], at: 4 },
  ],
  'smoked-mackerel-pilaf': [
    { was: ['Coriander (leaves)', '1 tsp'], now: ['Coriander (leaves)', '¼ cup', 'fresh', 30] },
  ],
  'baked-vegie-samosas': [
    { was: ['Coriander (leaves)', '1 tsp'], now: ['Coriander (leaves)', '15 g', 'fresh, ½ bunch'] },
  ],
  'chicken-tikka-masala': [
    { was: ['Coriander (leaves)', '1 TBsp'], now: ['Coriander (leaves)', '3 TBsp', 'fresh, roughly torn', 30] },
    { was: ['Chicken (boneless)', '400 g'], now: ['Chicken (boneless)', '800 g', '4 breasts'] },
  ],
  'quiche': [
    { now: ['Milk', '1 ½ cup'], at: 6 },
  ],
  'coconut-ice': [
    { now: ['Coconut (desicated)', '¾ cup'], at: 5 },
  ],
  'ginger-crunch': [
    { now: ['Flour (Plain)', '1 cup'], at: 3 },
  ],
  'chai': [
    { now: ['Tea (loose leaf)', '200 g'], at: 8 },
  ],
  'slow-cooked-beef-in-beer': [
    { now: ['Tinned tomato', '1', 'use 400 g, diced'], at: 12 },
  ],
  'spaghetti-carbonara': [
    { now: ['Cream', '300 mL'], at: 6 },
  ],
  'cambodian-coconut-beef-curry': [
    { now: ['Coconut cream', '400 mL', '1 tin coconut milk'], at: 4 },
    { was: ['Coconut (desicated)', '400 g'], now: ['Coconut (shredded)', '25 g', 'toasted'] },
  ],
  'fluffy-pancakes': [
    { now: ['Shortening', '¼ cup', 'melted'], at: 6 },
  ],
  'easy-coconut-slice': [
    { now: ['Milk', '½ cup'], at: 5 },
  ],
  'salmon-filo-parcel': [
    { now: ['Butter', '2 TBsp', 'melted'], at: 2 },
  ],
  'pumpkin-risotto': [
    { now: ['Cheese: Parmesan', '½ cup', 'optional'], at: 9 },
  ],
  'thai-red-fish-curry': [
    { now: ['Red Onion', '2', 'finely chopped'], at: 2 },
  ],
  'massaman-curry': [
    { now: ['Onion', '1', 'large'], at: 11 },
    { was: ['Coconut cream', '400 mL'], now: ['Coconut cream', '800 mL', '2 tins'] },
  ],
  'macaroni-cheese': [
    { now: ['Onion', '1', 'small, finely chopped'], at: 7 },
    { was: ['Cheese: Cheddar', '2 cup'], now: ['Cheese: Cheddar', '2 cup', '', 240] },
  ],
  'baked-chicken-and-sweet-corn-risotto': [
    { now: ['Spring onion', '4', 'use ½ cup, chopped'], at: 10 },
  ],
  'fried-prawns-with-garlic': [
    { now: ['Spring onion', '1', 'finely chopped'], at: 7 },
    { was: ['Prawns', '250 g'], now: ['Prawns', '250 g', '8 prawns'] },
  ],
  'coleslaw': [
    { now: ['Carrot', '2', 'use 1 cup, grated'], at: 4 },
    { was: ['Cabbage', '4 cup'], now: ['Cabbage', '4 cup', '', 320] },
  ],
  'tuna-and-vegie-fritters': [
    { now: ['Carrot', '1', 'large, grated'], at: 2 },
  ],
  'chicken-casserole': [
    { now: ['Wine: white', '100 mL'], at: 5 },
  ],
  'pea-and-sausage-risotto': [
    { now: ['Wine: white', '½ cup'], at: 4 },
  ],
  'caramelised-onion-marmalade': [
    { now: ['Vinegar', '300 mL', 'red wine vinegar'], at: 12 },
  ],
  'christmas-cake': [
    { now: ['Brandy', '1 TBsp'], at: 16 },
  ],
  'chicken-fajitas': [
    { now: ['Salsa', '½ cup'], at: 12 },
    { was: ['Cloves (ground)', '2 g'], now: ['Garlic', '2', 'finely diced'] },
  ],
  'slow-cooker-satay-pork': [
    { now: ['Peanuts (unsalted)', '2 TBsp', 'coarsely chopped'], at: 12 },
  ],
  'vegan-macaroni': [
    { now: ['Nutritional yeast', '2 TBsp', 'flakes'], at: 11 },
  ],
  'cambodian-fish-amok': [
    { now: ['Lime leaves', '6', 'or lime zest'], at: 11 },
    { now: ['Lemongrass', '2', 'finely chopped'], at: 12 },
    { now: ['Oil: vegetable', '1 TBsp'], at: 13 },
  ],
  'prawn-curry': [
    { now: ['Lime leaves', '4'], at: 15 },
  ],
  'slow-cooked-caramel-pork': [
    { now: ['Lime leaves', '2', 'finely shredded'], at: 12 },
  ],
  'sweet-corn-with-lime-and-chilli-butter': [
    { now: ['Lemongrass', '1', 'bruised'], at: 6 },
  ],
  'banana-and-apple-bread': [
    { now: ['Orange juice', '¼ cup'], at: 15 },
  ],
  'fish-laksa': [
    { now: ['Coriander (leaves)', '10 g'], at: 14 },
  ],
  'chilli-con-carne': [
    { now: ['Chilli powder', '1 ½ tsp'], at: 3 },
  ],
  'apricot-satay-beef': [
    { now: ['Ginger (crushed)', '1 tsp'], at: 4 },
  ],
  'pumpkin-banana-bread': [
    { now: ['Baking powder', '½ tsp'], at: 2 },
  ],
  'smoked-salmon-salad': [
    { now: ['Capsicum (red)', '1'], at: 7 },
  ],
  'honeycomb': [
    { was: ['Vinegar', '335 mL'], now: ['Sugar (white)', '335 g', '1 ½ cups'] },
  ],
  'coconut-chocolate-brownies': [
    { was: ['Baking paper', '2'], now: ['Baking powder', '½ tsp'] },
  ],
  'afghan-biscuits': [
    { was: ['Butter', '200 g'], now: ['Butter', '¼ tsp', 'for the icing, softened'], nth: 1 },
  ],
  'middle-eastern-chicken-stew': [
    { was: ['Cumin (ground)', '1 tsp'], now: ['Cinnamon (ground)', '1 tsp'] },
  ],
  'tandoori-chicken': [
    { was: ['Curry paste', '1 TBsp'], nth: 1 },
    { was: ['Stock: vegetable', '5 mL'], now: ['Garlic', '2', 'crushed'] },
    { was: ['Butter', '20 g'], now: ['Worcestershire sauce', '3 tsp'] },
    { now: ['Lemon juice', '1 TBsp'], at: 2 },
    { now: ['Garam Marsala', '½ tsp'], at: 2 },
    { now: ['Chilli powder', '¼ tsp'], at: 2 },
    { now: ['Tumeric', '1 tsp'], at: 2 },
    { now: ['Cumin (ground)', '½ tsp'], at: 2 },
    { now: ['Coriander (ground)', '½ tsp'], at: 2 },
    { now: ['Ginger (crushed)', '½ tsp'], at: 2 },
  ],
  'mediterranean-slow-cooked-pork': [
    { was: ['Pork Chops', '4'], now: ['Pork (Roast)', '1000 g', 'pork neck'] },
  ],
  'sticky-chinese-pork': [
    { was: ['Pork strips', '1000 g'], now: ['Pork strips', '600 g'] },
    { was: ['Soy sauce', '4 TBsp'], now: ['Soy sauce', '1 ½ TBsp'] },
    { was: ['Garlic', '4'], now: ['Garlic', '2'] },
    { was: ['Stock: chicken', '1 cup'], now: ['Stock: chicken', '¼ cup'] },
    { page: ['Chinese Sticky Pork', 'Sticky Chinese pork stir-fry'] },
    { method: 'Place the pork, honey, soy sauce, garlic, rice wine and sugar in a large bowl and mix thoroughly. Cover and marinate for 4 hours', why: 'The stir-fry’s own method. It has the slow cooker one now' },
  ],
  'potato-salad': [
    { was: ['Potatoes', '750 g', '12 small potatoes'], now: ['Potatoes', '750 g', '2 to 3 cups, diced and cooked'] },
    { was: ['Eggs (whole)', '1'], now: ['Eggs (whole)', '2', 'hard boiled, chopped'] },
    { was: ['Mayonnaise', '60 mL'], now: ['Mayonnaise', '1 cup', '½ to 1 cup'] },
    { page: ['Potato salad', 'Potato Salad'] },
    { serves: [6, 4] },
    { method: 'Place the potatoes in a large saucepan and cover with cold water. Bring to the boil over high heat. Boil, uncovered, for 10 minutes or until tender when pierced with a skewer. Drain, then set aside for 30 minutes to cool completely. Cut in half and place in a large serving bowl.', why: 'Its own method. It has the bacon and gherkin salad’s now' },
  ],
  'ham-rice-paper-rolls': [
    { was: ['Rice Paper', '8'], now: ['Rice Paper', '12', 'small'] },
    { now: ['Tomato sauce', '2 TBsp', 'dipping sauce'], at: 5 },
    { now: ['BBQ sauce', '1 TBsp', 'dipping sauce'], at: 6 },
    { now: ['Soy sauce', '1 tsp', 'dipping sauce'], at: 7 },
    { now: ['Honey', '1 tsp', 'dipping sauce'], at: 8 },
    { page: ['Rice paper rolls', 'ham and vegetable rice paper rolls'] },
    { method: 'Place noodles in a heatproof bowl and cover with boiling water. Set aside for 5 minutes. Drain.', why: 'Its own method. It has the noodle and zucchini one now' },
  ],
  'lemon-slice-2': [
    { page: ['Lemon Slice', 'Lemon slice (gluten free)'] },
  ],
  'anzacs': [
    { was: ['Rolled oats (quick)', '¾ cup'], now: ['Rolled oats (quick)', '1 ¼ cup'] },
    { was: ['Coconut (desicated)', '⅔ cup'], now: ['Coconut (desicated)', '1 ¼ cup'] },
    { was: ['Flour (Plain)', '½ cup'], now: ['Flour (Plain)', '1 cup'] },
    { was: ['Butter', '50 g'], now: ['Butter', '150 g', 'unsalted'] },
    { was: ['Golden syrup', '1 TBsp'], now: ['Golden syrup', '¼ cup'] },
    { was: ['Sugar (white)', '⅓ cup'], now: ['Sugar (white)', '1 cup', 'raw sugar'] },
    { page: [null, 'Delicious Anzac biscuit'] },
  ],
  'pasta-with-peanut-sauce': [
    { serves: [4, 2] },
  ],
  'moroccan-vegetable-casserole': [
    { serves: [8, 4] },
  ],
  'chocolate-rice-pudding': [
    { serves: [8, 4] },
  ],
  'steak-and-kidney-pie': [
    { serves: [6, 4] },
  ],
  'oaty-fruit-pancakes': [
    { serves: [6, 4] },
  ],
  'snowpea-salad-with-japanese-dressing': [
    { serves: [6, 4] },
  ],
  'coconut-rough-ice-cream': [
    { serves: [6, 4] },
  ],
  'cheeseburgers': [
    { serves: [6, 10] },
  ],
  'pineapple-sago': [
    { serves: [6, 8] },
  ],
  'roasted-capsicum-dip': [
    { serves: [12, 8] },
  ],
  'baklava': [
    { serves: [12, 20] },
  ],
  'choc-chip-biscuits': [
    { serves: [12, 20] },
  ],
  'golden-oat-biscuits': [
    { serves: [12, 35] },
  ],
  'dairy-free-beef-stroganoff': [
    { was: ['Steak: beef', '1000 g'], now: ['Steak: beef', '300 g'] },
  ],
  'smoked-salmon-broccoli-pilaf': [
    { was: ['Rice: white', '⅔ cup'], now: ['Rice: white', '1 ½ cup'] },
  ],
  'tuna-sweet-potato-patties': [
    { was: ['Sweet potato', '750 g'], now: ['Sweet potato', '500 g', '2 small'] },
    { was: ['Bread crumbs (dried)', '1 cup'], now: ['Bread crumbs (dried)', '1 cup', '', 80] },
  ],
  'roast-root-veg-and-fennel': [
    { was: ['Beetroot', '2', 'use 350 g'], now: ['Beetroot', '3', 'use 350 g'] },
  ],
  'banana-crepes': [
    { was: ['Eggs (yolks)', '1'], now: ['Eggs (whole)', '3', 'use the yolks'] },
  ],
  'slow-roasted-mediterreanean-lamb': [
    { was: ['Rosemary', '20'], now: ['Rosemary', '1', 'use 20 g'] },
  ],
  'ikea-meatballs': [
    { was: ['Onion', '2 ½'], now: ['Onion', '1', 'use 2 ½ TBsp, finely chopped'] },
  ],
  'sweet-potato-felafel': [
    { was: ['Sweet potato', '800 g'], now: ['Sweet potato', '255 g', '2 medium'] },
  ],
  'caesar-salad': [
    { was: ['bread slices', '2'], now: ['bread slices', '6', 'or 2 small sourdough rolls'] },
  ],
  'chinese-chicken-with-cashew-nut': [
    { was: ['Chicken (boneless)', '400 g'], now: ['Chicken (boneless)', '800 g', '4 breasts'] },
    { was: ['Noodles (egg)', '4 cup'], now: ['Noodles (egg)', '4 cup', '', 225] },
  ],
  'sweet-and-spicy-chicken': [
    { was: ['Chicken (boneless)', '400 g'], now: ['Chicken (boneless)', '800 g', '4 small breasts'] },
  ],
  'chicken-marsala': [
    { was: ['Chicken (boneless)', '400 g'], now: ['Chicken (boneless)', '800 g', '4 breasts'] },
  ],
  'chicken-and-corn-soup': [
    { was: ['Chicken (boneless)', '200 g'], now: ['Chicken (boneless)', '400 g', '2 breasts'] },
  ],
  'butter-chicken-dairy-free': [
    { was: ['Chicken (boneless)', '200 g'], now: ['Chicken (boneless)', '400 g', '2 large breasts'] },
  ],
  'chicken-and-sundried-tomato-risotto': [
    { was: ['Chicken (boneless)', '200 g'], now: ['Chicken (boneless)', '400 g', '2 breasts'] },
    { was: ['Spinach leaves', '2 cup'], now: ['Spinach leaves', '2 cup', '', 100] },
  ],
  'smoked-chicken-risotto': [
    { was: ['Chicken (boneless)', '200 g'], now: ['Chicken (boneless)', '400 g', '2 breasts, skin on'] },
  ],
  'chicken-primavera-risotto': [
    { was: ['Chicken (boneless)', '250 g'], now: ['Chicken (boneless)', '400 g', '2 breasts'] },
  ],
  'slow-cooked-chicken-in-mango-sauce': [
    { was: ['Chicken (boneless)', '400 g'], now: ['Chicken (boneless)', '800 g', '4 breasts'] },
  ],
  'low-fat-fish-and-chips': [
    { was: ['Fish: White', '400 g'], now: ['Fish: White', '400 g', '4 fillets'] },
  ],
  'steamed-ginger-fish': [
    { was: ['Fish: White', '400 g'], now: ['Fish: White', '400 g', '4 fillets'] },
    { was: ['Coriander (leaves)', '½ cup'], now: ['Coriander (leaves)', '½ cup', '', 10] },
  ],
  'moroccan-chicken-wrap': [
    { was: ['Chicken (boneless)', '400 g'], now: ['Chicken (boneless)', '400 g', '4 large thigh fillets'] },
  ],
  'thai-baked-fish': [
    { was: ['Fish: White', '600 g'], now: ['Fish: White', '600 g', '4 fillets'] },
  ],
  'baked-fish-with-steamed-vegetables': [
    { was: ['Fish: White', '500 g'], now: ['Fish: White', '500 g', '4 fillets'] },
  ],
  'soy-ginger-fish': [
    { was: ['Fish: White', '400 g'], now: ['Fish: White', '400 g', '4 fillets'] },
  ],
  'sweet-and-sour-chicken': [
    { was: ['Chicken (with bones)', '1200 g'], now: ['Chicken (with bones)', '1200 g', '8 thighs'] },
    { was: ['Rice: white', '2 cup'], now: ['Rice: white', '2 cup', 'cooked. Start with about ⅔ cup uncooked', 500] },
  ],
  'philippines-chicken': [
    { was: ['Chicken (with bones)', '1000 g'], now: ['Chicken (with bones)', '1000 g', '1 whole chicken, cut up'] },
  ],
  'lemon-chicken': [
    { was: ['Chicken (boneless)', '1000 g'], now: ['Chicken (boneless)', '1000 g', '4 to 5 breasts'] },
  ],
  'quick-roast-chicken': [
    { was: ['Chicken (with bones)', '1500 g'], now: ['Chicken (with bones)', '1500 g', '4 large portions'] },
  ],
  'chicken-vegetable-pasta-bake': [
    { was: ['Chicken (cooked)', '1000 g'], now: ['Chicken (cooked)', '1000 g', '1 large roast chicken'] },
  ],
  'coq-au-vin': [
    { was: ['Chicken (with bones)', '1200 g'], now: ['Chicken (with bones)', '1200 g', '8 small thigh cutlets'] },
  ],
  'chicken-cordon-bleu': [
    { was: ['Chicken (boneless)', '800 g'], now: ['Chicken (boneless)', '800 g', '4 breasts'] },
  ],
  'japanese-chargrilled-chicken': [
    { was: ['Chicken (boneless)', '700 g'], now: ['Chicken (boneless)', '700 g', '4 breasts'] },
  ],
  'sticky-chilli-chicken': [
    { was: ['Chicken (boneless)', '1000 g'], now: ['Chicken (boneless)', '1000 g', '8 thighs'] },
  ],
  'chicken-and-prawn-jambalaya': [
    { was: ['Chicken (with bones)', '1200 g'], now: ['Chicken (with bones)', '1200 g', '8 legs'] },
    { was: ['Prawns', '200 g'], now: ['Prawns', '200 g', '8 large prawns'] },
    { was: ['Chorizo', '150 g'], now: ['Chorizo', '150 g', '2 chorizo'] },
  ],
  'sticky-bbq-chicken': [
    { was: ['Chicken (with bones)', '1400 g'], now: ['Chicken (with bones)', '1400 g', '8 thigh cutlets'] },
  ],
  'tandoori-chicken-pizza': [
    { was: ['Chicken (boneless)', '400 g'], now: ['Chicken (boneless)', '400 g', '2 breasts, poached'] },
  ],
  'roast-chicken-with-leek-sage-gravy': [
    { was: ['Chicken (with bones)', '1800 g'], now: ['Chicken (with bones)', '1800 g', '8 marylands'] },
  ],
  'chicken-with-spinach-and-white-beans': [
    { was: ['Chicken (with bones)', '1200 g'], now: ['Chicken (with bones)', '1200 g', '8 small thigh cutlets'] },
  ],
  'chicken-kung-pao': [
    { was: ['Chicken (boneless)', '1000 g'], now: ['Chicken (boneless)', '1000 g', '8 large thigh fillets'] },
  ],
  'italian-style-lemon-chicken': [
    { was: ['Chicken (boneless)', '750 g'], now: ['Chicken (boneless)', '750 g', '3 breasts'] },
  ],
  'sweet-and-sticky-vegemite-chicken': [
    { was: ['Chicken (drumsticks)', '400 g'], now: ['Chicken (drumsticks)', '400 g', '8 drumsticks'] },
  ],
  'steak-pizzaiola': [
    { was: ['Steak: beef', '600 g'], now: ['Steak: beef', '600 g', '4 rump steaks'] },
  ],
  'steak-in-balsamic-vinegar': [
    { was: ['Steak: beef', '400 g'], now: ['Steak: beef', '400 g', '2 steaks'] },
  ],
  'lamb-casserole': [
    { was: ['Lamb chops', '800 g'], now: ['Lamb chops', '800 g', '4 leg chops'] },
  ],
  'baked-lamb-chops': [
    { was: ['Lamb chops', '400 g'], now: ['Lamb chops', '400 g', '8 loin chops'] },
  ],
  'marinated-lamb-chops': [
    { was: ['Lamb chops', '600 g'], now: ['Lamb chops', '600 g', '4 chops'] },
  ],
  'balsamic-bbq-lamb': [
    { was: ['Lamb chops', '800 g'], now: ['Lamb chops', '800 g', '6 forequarter chops'] },
  ],
  'spice-rubbed-lamb-rack': [
    { was: ['Lamb cutlets', '600 g'], now: ['Lamb cutlets', '600 g', '4 racks'] },
  ],
  'braised-sausages-with-couscous': [
    { was: ['Sausages', '600 g'], now: ['Sausages', '600 g', '8 sausages'] },
  ],
  'sausage-lentil-casserole': [
    { was: ['Sausages', '600 g'], now: ['Sausages', '600 g', '8 sausages'] },
  ],
  'moroccan-spicy-sausages': [
    { was: ['Sausages', '600 g'], now: ['Sausages', '600 g', '8 sausages'] },
    { was: ['Parsley', '1 cup'], now: ['Parsley', '1 cup', '', 50] },
  ],
  'sausage-platter': [
    { was: ['Sausages', '600 g'], now: ['Sausages', '600 g', '8 sausages'] },
  ],
  'prawn-and-tomato-spaghetti': [
    { was: ['Prawns', '650 g'], now: ['Prawns', '650 g', '20 prawns'] },
  ],
  'spicy-asian-prawns': [
    { was: ['Prawns', '200 g'], now: ['Prawns', '200 g', '12 prawns'] },
  ],
  'soy-sherry-lamb-shanks': [
    { was: ['Rice: white', '4 cup'], now: ['Rice: white', '4 cup', 'cooked. Start with about 1 ⅓ cup uncooked', 1000] },
  ],
  'fish-jambalaya': [
    { was: ['Rice: white', '2 cup'], now: ['Rice: white', '2 cup', 'cooked. Start with about ⅔ cup uncooked', 500] },
  ],
  'echidna-balls': [
    { was: ['Rice: white', '1 ½ cup'], now: ['Rice: white', '1 ½ cup', 'cooked. Start with about ½ cup uncooked', 375] },
  ],
  'kedgeree': [
    { was: ['Rice: white', '1 cup'], now: ['Rice: white', '1 cup', 'cooked. Start with about ⅓ cup uncooked', 250] },
  ],
  'felafel': [
    { was: ['Parsley', '1 cup'], now: ['Parsley', '1 cup', '', 50] },
  ],
  'baked-gnocchi-with-blue-cheese': [
    { was: ['Bread crumbs (fresh)', '1 cup'], now: ['Bread crumbs (fresh)', '1 cup', '', 70] },
    { was: ['Cheese: Parmesan', '⅔ cup'], now: ['Cheese: Parmesan', '⅔ cup', '', 50] },
  ],
  'hedgehogs': [
    { was: ['Rolled oats (quick)', '3 cup'], now: ['Rolled oats (quick)', '3 cup', '', 250] },
  ],
  'marshmallow-cones': [
    { was: ['lollies', '4 cup'], now: ['lollies', '4 cup', '', 600] },
  ],
  'parsley-and-walnut-pesto': [
    { was: ['Parsley', '1 ½ cup'], now: ['Parsley', '1 ½ cup', '', 100] },
  ],
  'cheese-bacon-puffs': [
    { was: ['Cheese: Cheddar', '2 cup'], now: ['Cheese: Cheddar', '2 cup', '', 240] },
  ],
  'rainbow-salad': [
    { was: ['Red Cabbage', '2 ½ cup'], now: ['Red Cabbage', '2 ½ cup', '', 200] },
  ],
  'vietnamese-rice-paper-rolls': [
    { was: ['Coriander (leaves)', '½ cup'], now: ['Coriander (leaves)', '½ cup', '', 10] },
  ],
  'broad-bean-carbonara': [
    { was: ['Cheese: Parmesan', '1 cup'], now: ['Cheese: Parmesan', '1 cup', '', 80] },
  ],
  'smokey-bbq-chicken-pizza': [
    { was: ['Cheese: Cheddar', '2 cup'], now: ['Cheese: Cheddar', '2 cup', '', 240] },
  ],
  'chewy-anzac-biscuits': [
    { was: ['Coconut (desicated)', '1 cup'], now: ['Coconut (desicated)', '1 cup', '', 75] },
  ],
  'haloumi-salad': [
    { was: ['Spinach leaves', '2 cup'], now: ['Spinach leaves', '2 cup', '', 100] },
  ],
  'korean-chicken-with-pickled-cabbage-salad': [
    { was: ['Mint', '1 cup'], now: ['Mint', '1 cup', '', 40] },
    { was: ['Chicken (boneless)', '500 g'], now: ['Chicken (boneless)', '600 g', '6 thighs, 150 g a serve'] },
  ],
  'oven-baked-sausages-cherry-tomatoes': [
    { was: ['Basil', '½ cup'], now: ['Basil', '½ cup', '', 30] },
  ],
  'hot-chocolate': [
    { was: ['Chocolate (dark)', '6 g'], now: ['Chocolate (dark)', '125 g', 'broken in pieces'] },
    { was: ['Cocoa', '¼ cup'], now: ['Cocoa', '¾ cup', '', 75] },
    { was: ['Cream', '100 mL'], now: ['Cream', '300 mL', 'plus some whipped, to serve'] },
  ],
  'slow-cooker-chicken-korma': [
    { serves: [4, 8] },
  ],
  'albert-square': [
    { note: 'To revisit: check the flour. It says ⅓ cup self-raising here, and the old recipe database had 200 g. The wiki page of this name holds a different recipe.' },
  ],
};

/** Settled on 1 Jan 2027, after the rest. The weights are to buy: a slice of salami as 10 g, of cheddar as 20 g. */
export const DECIDED_LATER = '2027-01-01';
export const LATER = {
  pizza: [
    { was: ['Salami', '10 g'], now: ['Salami', '100 g', '10 slices'] },
  ],
  'reuben-sandwich': [
    { was: ['Cheese: Cheddar', '10 g', 'use 6 slices'], now: ['Cheese: Cheddar', '120 g', '6 slices'] },
  ],
};

export const METHODS = {
  'sticky-chinese-pork': [
    'Combine pork, sugar, soy sauce, five spice and fish sauce in a medium bowl. Toss to coat.',
    'Cook rice stick noodles, following packet directions until tender. Drain well. Cover to keep warm.',
    'Heat 1 tablespoon of oil in a wok or large frying pan over medium-high heat. Stir-fry pork, in 2 batches, for 1 to 2 minutes or until golden. Transfer to a bowl.',
    'Heat remaining oil in wok over high heat. Stir-fry onion, ginger, garlic, capsicum and carrot for 5 minutes or until just tender. Add pork, pak choy, snow peas, stock and oyster sauce. Stir-fry for 2 to 3 minutes or until pork is cooked through and snow peas are tender. Top with cashews, onion and chilli. Serve with rice noodles.',
  ],
  'potato-salad': [
    'Gently combine ingredients.',
    'Chill before serving',
  ],
  'ham-rice-paper-rolls': [
    'Cut ham into thin strips. Grate carrot. Cut sides from capsicum and discard seeds and membrane. Cut capsicum into thin strips. Tear lettuce into small pieces. Place ham and vegetables in piles on a large platter.',
    'Place a clean, dry tea towel on the workbench. Half-fill a large, shallow bowl with warm water. Dip 1 rice paper wrapper in water. Soak for 10 to 20 seconds or until it starts to soften. Remove, allowing excess water to drain. Place on the tea towel.',
    'Place lettuce, capsicum, carrot and ham on 1 edge of rice paper, leaving about 2cm at each end (don\'t overfill or rice paper wrapper will split). Fold edges in and roll up to enclose filling. Place roll, seam side down, on a plate. Cover with a damp tea towel.',
    'Repeat with remaining rice paper and filling to make 12 rolls.',
    'Make dipping sauce Combine ingredients in a bowl. Serve rolls with dipping sauce.',
  ],
};

/** On the wiki page of a recipe the file has already, which holds two. */
export const NEW_RECIPES = [
  { beside: 'pea-and-ham-soup',
    recipe: { id: 'pea-and-ham-soup-slow-cooker', name: 'Pea and Ham Soup (slow cooker)', category: 'Starter', servings: 6, slowCooker: true, inSeason: true, notes: 'Serves 6 to 8.', images: [], source: 'wiki', wikiTitle: 'Pea and Ham Soup', sourceUrl: 'https://www.recipetineats.com/pea-and-ham-soup/' },
    lines: [
      ['Split peas', '500 g', 'dried'],
      ['Ham bones', '1500 g', 'ham hock, 1.2 to 1.5 kg'],
      ['Salt', '¼ tsp'],
      ['Pepper', '¾ tsp', 'black'],
      ['Garlic', '2', 'minced'],
      ['Bay leaf', '2'],
      ['Onion', '1', 'finely chopped'],
      ['Carrot', '1', 'peeled, finely chopped'],
      ['Celery', '2', 'sticks, finely chopped'],
      ['Parsley', '10 g', 'to serve'],
    ],
    method: [
      'Put the peas in the slow cooker and push the ham hock down into them. Add everything else except the parsley, then pour over 8 cups of water.',
      'Cook on low for 8 to 10 hours, or on high for 6 hours. (On the stove, 2 ½ hours on low. In a pressure cooker, 1 hour to 1 hour 20 minutes on high.)',
      'Take out the ham hock and shred the meat. Throw away the bone and fatty skin.',
      'Take out the bay leaves. Blitz 2 or 3 times with a stick blender, to thicken the soup without making it smooth.',
      'Stir the ham back in. Taste before adding salt, as the ham is salty.',
      'Serve with parsley and crusty bread.',
    ] },
];
