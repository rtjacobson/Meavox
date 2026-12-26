import "server-only";
import type { ParsedItem, ParseMenuResponse } from "./parsedMenu";
import type { DietaryTag } from "./types";

/**
 * Models are tried in order; a busy/retired model falls through to the next one.
 * Set GEMINI_MODEL to pin a single model (no fallback). Google retires older
 * models for new accounts (gemini-2.5-flash already 404s), so check the model list
 * if parsing starts failing with "model not found".
 */
const MODELS = process.env.GEMINI_MODEL
  ? [process.env.GEMINI_MODEL]
  : ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
const TIMEOUT_MS = 28_000; // per attempt; the route allows 60s total

/** An error whose message is safe to show to the user. */
export class ParseError extends Error {
  status: number;
  /** True when trying a different model might succeed (busy, rate-limited, retired, slow). */
  retryable: boolean;
  constructor(message: string, status = 502, retryable = false) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

const INTRO_IMAGES =
  "You are reading photos (or a PDF) of a restaurant menu, possibly several pages of the same menu. Extract the menu as JSON.";
const INTRO_TEXT =
  "You are reading the text of a restaurant's web page that contains its menu. The text was scraped automatically, so it may include navigation, opening hours, reviews, and promotional copy mixed in. Extract the menu as JSON.";

const RULES = `Rules:
- Only include what is actually printed. Never invent items, prices, or descriptions.
- restaurantName and address: only if visible on the menu, otherwise an empty string.
- One entry per orderable dish or drink. Use the section headings as "category" (e.g. "Starters", "Mains", "Drinks"). Copy each heading as printed (do not rename, merge, or invent headings); items under a sub-heading such as "Beer" or "Wine" use that sub-heading. List items in the order they appear on the menu. If there is no heading, use "Menu".
- "description": the menu's own description text, or an empty string if there is none. If an item lists several sizes or variants, put them in the description (e.g. "Small $6 / Large $9").
- "price": a number in dollars, no currency symbol. If an item has several sizes, use the lowest price. Use 0 only if the menu explicitly says the item is free, complimentary, or costs $0. Use null if it says "market price" or "ask server", or shows no price.
- "dietary_tags": only tags the menu itself explicitly marks on that item (labels or symbols such as "GF", "(V)", "VG", "DF", "NF", or a legend that defines a symbol, or words like "gluten free", "vegetarian", "vegan", "dairy free", "nut free", "spicy"). Never infer a tag from the ingredients or the dish name, and never guess. Allowed values: "GF" (gluten-free), "DF" (dairy-free), "NF" (nut-free), "V" (vegetarian), "VG" (vegan), "Spicy". Use an empty array if none.
- Combine all pages into one list. Do not repeat an item that appears twice.
- Ignore ads, legal notices, opening hours, reviews, and anything that is not a menu item.`;

export type MenuInput =
  | { kind: "images"; images: { mimeType: string; data: Buffer }[] }
  | { kind: "text"; text: string };

const SCHEMA = {
  type: "OBJECT",
  properties: {
    restaurantName: { type: "STRING" },
    address: { type: "STRING" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          description: { type: "STRING" },
          price: { type: "NUMBER", nullable: true },
          category: { type: "STRING" },
          dietary_tags: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["name", "description", "price", "category", "dietary_tags"],
      },
    },
  },
  required: ["restaurantName", "address", "items"],
};

const TAG_ALIASES: Record<string, DietaryTag> = {
  gf: "GF",
  "gluten free": "GF",
  "gluten-free": "GF",
  df: "DF",
  "dairy free": "DF",
  "dairy-free": "DF",
  nf: "NF",
  "nut free": "NF",
  "nut-free": "NF",
  v: "V",
  veg: "V",
  vegetarian: "V",
  vg: "VG",
  vegan: "VG",
  spicy: "Spicy",
};

function normalizeTags(raw: unknown): DietaryTag[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<DietaryTag>();
  for (const t of raw) {
    const tag = typeof t === "string" ? TAG_ALIASES[t.trim().toLowerCase()] : undefined;
    if (tag) out.add(tag);
  }
  return [...out];
}

function normalizePrice(raw: unknown): number | null {
  let n = typeof raw === "number" ? raw : NaN;
  if (typeof raw === "string") {
    if (/^\s*(free|complimentary)\s*$/i.test(raw)) return 0;
    const digits = raw.replace(/[^0-9.]/g, "");
    if (digits) n = Number(digits);
  }
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** "BREAKFAST" -> "Breakfast". Leaves mixed-case and very short text (e.g. "BBQ") alone. */
function fixShouting(s: string): string {
  if (s.length < 4 || s !== s.toUpperCase() || s === s.toLowerCase()) return s;
  return s.toLowerCase().replace(/(^|[\s&/-])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** Turn the model's JSON into our shape, dropping anything unusable. */
export function normalizeParsed(json: unknown): Pick<ParseMenuResponse, "restaurant" | "items"> {
  const obj = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: ParsedItem[] = [];
  for (const r of rawItems) {
    if (!r || typeof r !== "object") continue;
    const it = r as Record<string, unknown>;
    const name = fixShouting(str(it.name));
    if (!name) continue;
    items.push({
      name,
      description: str(it.description),
      price: normalizePrice(it.price),
      category: fixShouting(str(it.category)) || "Menu",
      tags: normalizeTags(it.dietary_tags),
    });
  }
  return { restaurant: { name: fixShouting(str(obj.restaurantName)), address: str(obj.address) }, items };
}

function httpError(status: number, body: unknown, model: string): ParseError {
  const err = (body as { error?: { message?: string; status?: string; details?: { reason?: string }[] } })?.error;
  const reason = err?.details?.find((d) => d?.reason)?.reason;
  if (status === 429 || err?.status === "RESOURCE_EXHAUSTED") {
    return new ParseError(
      "The AI service is busy or the free-tier limit was reached. Please wait a minute and try again.",
      429,
      true,
    );
  }
  if (reason === "API_KEY_INVALID" || status === 401 || status === 403) {
    return new ParseError(
      "The AI service rejected the API key. Check AI_API_KEY in .env.local (and that the Gemini API is enabled for it), then restart the dev server.",
      502,
    );
  }
  if (status === 404) {
    return new ParseError(
      `The AI model "${model}" isn't available to this key. Set GEMINI_MODEL in .env.local to a current model.`,
      502,
      true,
    );
  }
  if (status === 400) {
    return new ParseError("The AI service couldn't process those photos. Try clearer or fewer images.", 502);
  }
  if (status >= 500) {
    return new ParseError("The AI service is busy right now. Please try again in a moment.", 503, true);
  }
  return new ParseError("The AI service returned an unexpected error. Please try again.", 502);
}

async function attempt(
  model: string,
  apiKey: string,
  input: MenuInput,
): Promise<Pick<ParseMenuResponse, "restaurant" | "items">> {
  const parts =
    input.kind === "images"
      ? [
          { text: `${INTRO_IMAGES}\n\n${RULES}` },
          ...input.images.map((img) => ({
            inline_data: { mime_type: img.mimeType, data: img.data.toString("base64") },
          })),
        ]
      : [{ text: `${INTRO_TEXT}\n\n${RULES}` }, { text: `WEB PAGE TEXT:\n\n${input.text}` }];

  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: SCHEMA,
    },
  };

  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new ParseError(
      timedOut
        ? "Reading the menu took too long. Try fewer pages or a clearer photo."
        : "Couldn't reach the AI service. Check your internet connection and try again.",
      timedOut ? 504 : 502,
      true,
    );
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, payload, model);

  if (payload?.promptFeedback?.blockReason) {
    throw new ParseError("The AI service declined to read those photos. Try different images.", 422);
  }
  const text: string | undefined = payload?.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? "")
    .join("");
  if (!text) {
    throw new ParseError("The AI service returned nothing for those photos. Try clearer images.", 502, true);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ParseError("The AI response was cut off or malformed. Please try again.", 502, true);
  }

  const result = normalizeParsed(parsed);
  if (result.items.length === 0) {
    throw new ParseError(
      input.kind === "text"
        ? "We couldn't find any menu items on that page. Take a screenshot of the menu and use the Upload Photos tab instead."
        : "No menu items were found in those photos. Make sure the menu text is in focus and fills the frame.",
      422,
    );
  }
  return result;
}

/** Send menu photos, a PDF, or scraped page text to Gemini and return the structured menu. */
export async function parseMenuWithGemini(
  apiKey: string,
  input: MenuInput,
): Promise<Pick<ParseMenuResponse, "restaurant" | "items">> {
  let lastError: ParseError | undefined;
  for (const model of MODELS) {
    try {
      return await attempt(model, apiKey, input);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      lastError = e;
      if (!e.retryable) throw e;
      console.warn(`parse-menu: ${model} failed (${e.status}), trying next model if any`);
    }
  }
  throw lastError ?? new ParseError("Couldn't read the menu. Please try again.");
}
