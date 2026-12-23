/**
 * Maps a restaurant's own category heading to a canonical bucket so menus
 * display in a predictable order (starters → mains → sides → kids → desserts →
 * drinks) regardless of upload order or label wording. The original heading
 * text is still what gets displayed.
 */

export const UNCATEGORIZED_ORDER = 99;

// Checked in this order; the first bucket with a matching keyword wins.
// "Kids" and "Drinks" come first so e.g. "Kids Burgers" or "Beer & Wings"
// style headings land where a diner expects.
const BUCKETS: { order: number; keywords: string[] }[] = [
  { order: 60, keywords: ["kids", "kid's", "little one", "junior", "bambino", "children"] },
  {
    order: 80,
    keywords: [
      "drink", "beverage", "cocktail", "beer", "wine", "mocktail", "coffee", "soft drink",
      "soda", "juice", "tea", "spirit", "liquor", "whiskey", "bourbon", "vodka", "tequila",
      "draft", "draught", "cider", "seltzer", "smoothie", "shake",
    ],
  },
  { order: 70, keywords: ["dessert", "sweet", "treat", "ice cream", "pastr", "cake"] },
  { order: 50, keywords: ["side", "add-on", "add on", "addon", "extra", "a la carte", "à la carte", "enhancement"] },
  { order: 20, keywords: ["soup", "salad", "green", "bowl"] },
  {
    order: 10,
    keywords: ["appetizer", "starter", "shareable", "small plate", "bite", "snack", "wing", "dip", "tapas"],
  },
  {
    order: 30,
    keywords: ["burger", "sandwich", "handheld", "taco", "wrap", "flatbread", "pizza"],
  },
  {
    order: 40,
    keywords: [
      "entree", "entrée", "main", "plate", "steak", "seafood", "pasta", "specialt",
      "house favorite", "classic", "dinner",
    ],
  },
];

export function categoryOrder(name: string): number {
  const n = name.toLowerCase();
  for (const b of BUCKETS) {
    // Match at a word start only, so "tea" doesn't hit "steak".
    if (b.keywords.some((k) => new RegExp(`(^|[^a-zà-ÿ])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(n)))
      return b.order;
  }
  return UNCATEGORIZED_ORDER;
}

/** Unique category names sorted by bucket; ties keep the original (menu) order. */
export function sortCategories(names: string[]): string[] {
  const unique = [...new Set(names)];
  return unique
    .map((name, i) => ({ name, i, order: categoryOrder(name) }))
    .sort((a, b) => a.order - b.order || a.i - b.i)
    .map((c) => c.name);
}

/** Categories long enough that diners often want to collapse them by default. */
export function isDrinkCategory(name: string): boolean {
  return categoryOrder(name) === 80;
}
