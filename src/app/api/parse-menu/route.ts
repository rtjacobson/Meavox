import type { ParseMenuResponse } from "@/lib/parsedMenu";
import { MAX_PAGES } from "@/lib/parsedMenu";

const MAX_BYTES = 12 * 1024 * 1024; // per image; the client downsizes well below this

/**
 * POST multipart/form-data with one or more `images` files.
 *
 * STUB: returns a canned, realistic menu so the scan -> review -> publish flow
 * can be built and tested. To go live, replace the block marked TODO with a call
 * to your vision model (send every image in one request so multi-page menus are
 * parsed together) and return the same JSON shape with `stub: false`.
 * Keep the key server-side only (process.env.AI_API_KEY) — never NEXT_PUBLIC_.
 */
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Send the photos as multipart form data." }, { status: 400 });
  }

  const files = form.getAll("images").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return Response.json({ error: "Add at least one menu photo." }, { status: 400 });
  }
  if (files.length > MAX_PAGES) {
    return Response.json({ error: `Up to ${MAX_PAGES} pages per menu.` }, { status: 400 });
  }
  for (const f of files) {
    if (!f.type.startsWith("image/")) {
      return Response.json({ error: `"${f.name}" isn't an image.` }, { status: 400 });
    }
    if (f.size > MAX_BYTES) {
      return Response.json({ error: `"${f.name}" is too large (max 12 MB).` }, { status: 413 });
    }
  }

  // TODO: call the AI vision model here using process.env.AI_API_KEY.
  await new Promise((r) => setTimeout(r, 1200)); // feel like real work

  const body: ParseMenuResponse = {
    stub: true,
    pages: files.length,
    restaurant: { name: "Maple & Main Kitchen", address: "42 Main St" },
    items: [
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
      {
        name: "Side of Ranch",
        description: "Small cup of ranch dressing",
        price: 0,
        category: "Sides",
        tags: ["V", "GF"],
      },
      {
        name: "Lemonade",
        description: "Fresh-squeezed lemonade",
        price: 3.75,
        category: "Drinks",
        tags: ["V", "GF"],
      },
      {
        name: "Iced Tea",
        description: "Unsweetened black iced tea",
        price: 3,
        category: "Drinks",
        tags: ["V", "GF"],
      },
    ],
  };

  return Response.json(body);
}
