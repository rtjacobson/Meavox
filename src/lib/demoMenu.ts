import "server-only";
import type { ParsedItem } from "./parsedMenu";

/** Canned menu returned when no AI key is configured, so the scan flow can still be tested. */
export const DEMO_RESTAURANT = { name: "Maple & Main Kitchen", address: "42 Main St" };

export const DEMO_ITEMS: ParsedItem[] = [
  {
    name: "Classic Cheeseburger",
    description: "Beef patty, cheddar, lettuce, tomato, pickles, brioche bun",
    price: 13.5,
    category: "Mains",
    tags: [],
  },
  {
    name: "Grilled Salmon",
    description: "Grilled salmon fillet, lemon butter, roasted potatoes, green beans",
    price: 19,
    category: "Mains",
    tags: ["GF"],
  },
  {
    name: "Garden Pasta",
    description: "Penne, tomato basil sauce, zucchini, mushrooms, parmesan",
    price: 14,
    category: "Mains",
    tags: ["V"],
  },
  {
    name: "Spicy Chicken Sandwich",
    description: "Crispy chicken breast, hot sauce, slaw, pickles, potato roll",
    price: 12.75,
    category: "Mains",
    tags: ["Spicy"],
  },
  {
    name: "Caesar Salad",
    description: "Romaine, parmesan, croutons, Caesar dressing",
    price: 9.5,
    category: "Starters",
    tags: [],
  },
  {
    name: "Tomato Soup",
    description: "Creamy tomato soup with a grilled cheese crouton",
    price: 6.5,
    category: "Starters",
    tags: ["V"],
  },
  {
    name: "Buffalo Wings",
    description: "Six chicken wings tossed in buffalo sauce, celery sticks",
    price: 11,
    category: "Starters",
    tags: ["GF", "Spicy"],
  },
  {
    name: "French Fries",
    description: "Plain salted fries",
    price: 4.5,
    category: "Sides",
    tags: ["V", "GF"],
  },
  { name: "Side of Ranch", description: "Small cup of ranch dressing", price: 0, category: "Sides", tags: ["V", "GF"] },
  { name: "Lemonade", description: "Fresh-squeezed lemonade", price: 3.75, category: "Drinks", tags: ["V", "GF"] },
  { name: "Iced Tea", description: "Unsweetened black iced tea", price: 3, category: "Drinks", tags: ["V", "GF"] },
];
