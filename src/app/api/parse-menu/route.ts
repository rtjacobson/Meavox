import type { ParseMenuResponse } from "@/lib/parsedMenu";
import { MAX_PAGES } from "@/lib/parsedMenu";
import { ParseError, parseMenuWithGemini, type MenuInput } from "@/lib/geminiParse";
import { PageError, extractJsonLdMenu, extractMenuText, fetchJinaText, fetchMenuPage, parseMenuUrl } from "@/lib/fetchMenuPage";
import { DEMO_ITEMS, DEMO_RESTAURANT } from "@/lib/demoMenu";
import { requireUser } from "@/lib/serverAuth";

export const maxDuration = 60; // seconds; fetching + vision parsing can take a while

const MAX_BYTES = 12 * 1024 * 1024; // per image; the client downsizes well below this
const MAX_TOTAL_BYTES = 18 * 1024 * 1024; // Gemini's inline-data request limit is ~20 MB

const fail = (error: string, status: number) => Response.json({ error }, { status });

function liveKey(): string | null {
  const k = process.env.AI_API_KEY?.trim();
  return k && !/^your_.*_here$/.test(k) ? k : null;
}

async function demo(source: ParseMenuResponse["source"], pages: number) {
  await new Promise((r) => setTimeout(r, 1200));
  const body: ParseMenuResponse = { stub: true, source, pages, restaurant: DEMO_RESTAURANT, items: DEMO_ITEMS };
  return Response.json(body);
}

async function runParse(apiKey: string, input: MenuInput, source: ParseMenuResponse["source"], pages: number) {
  try {
    const result = await parseMenuWithGemini(apiKey, input);
    const live: ParseMenuResponse = { stub: false, source, pages, ...result };
    return Response.json(live);
  } catch (e) {
    if (e instanceof ParseError) return fail(e.message, e.status);
    console.error("parse-menu failed:", e instanceof Error ? e.message : "unknown error");
    return fail("Something went wrong reading the menu. Please try again.", 500);
  }
}

/** Parse page text with Gemini and return a success response; throws ParseError/PageError on failure. */
async function parseOrThrow(apiKey: string, text: string) {
  const result = await parseMenuWithGemini(apiKey, { kind: "text", text });
  const live: ParseMenuResponse = { stub: false, source: "url", pages: 1, ...result };
  return Response.json(live);
}

/** Failures worth retrying with the next source: unreadable pages and "0 menu items found" (422). */
function isFallbackable(e: unknown) {
  return e instanceof PageError || (e instanceof ParseError && e.status === 422);
}

/** POST { url } — fetch a menu web page (or PDF) server-side and parse it. */
async function handleUrl(request: Request) {
  const body = await request.json().catch(() => null);
  const raw = typeof body?.url === "string" ? body.url : "";
  if (!raw.trim()) return fail("Paste a menu web address first.", 400);

  try {
    parseMenuUrl(raw); // reject bad/internal addresses before doing anything else
    const apiKey = liveKey();
    if (!apiKey) return demo("url", 1);

    // Step 1: direct fetch (JSON-LD menu first, then cleaned page text).
    let firstError: unknown = null;
    try {
      const page = await fetchMenuPage(raw);
      if (page.kind === "pdf") {
        return runParse(apiKey, { kind: "images", images: [{ mimeType: "application/pdf", data: page.data }] }, "url", 1);
      }
      const candidates: (() => string | null)[] = [
        () => extractJsonLdMenu(page.html),
        () => extractMenuText(page.html), // throws PageError when there's no readable text
      ];
      for (const get of candidates) {
        try {
          const text = get();
          if (text) return await parseOrThrow(apiKey, text);
        } catch (e) {
          if (!isFallbackable(e)) throw e;
          firstError ??= e;
        }
      }
    } catch (e) {
      if (!isFallbackable(e)) throw e;
      firstError ??= e;
    }

    // Step 2: Jina Reader (renders JS-heavy sites) — only when step 1 failed or found 0 items.
    const jina = await fetchJinaText(parseMenuUrl(raw).toString());
    if (jina) {
      try {
        return await parseOrThrow(apiKey, jina);
      } catch (e) {
        if (!isFallbackable(e)) throw e;
        firstError ??= e;
      }
    }

    // All attempts failed: surface the original error, unchanged.
    throw firstError ?? new PageError("We couldn't find any menu items on that page. Take a screenshot of the menu and use the Upload Photos tab instead.");
  } catch (e) {
    if (e instanceof PageError) return fail(e.message, e.status);
    if (e instanceof ParseError) return fail(e.message, e.status);
    console.error("parse-menu url failed:", e instanceof Error ? e.message : "unknown error");
    return fail("Something went wrong importing that page. Please try again.", 500);
  }
}

/** POST multipart/form-data with one or more `images` files. */
async function handlePhotos(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Send the photos as multipart form data.", 400);
  }

  const files = form.getAll("images").filter((f): f is File => f instanceof File);
  if (files.length === 0) return fail("Add at least one menu photo.", 400);
  if (files.length > MAX_PAGES) return fail(`Up to ${MAX_PAGES} pages per menu.`, 400);
  for (const f of files) {
    if (!f.type.startsWith("image/") && f.type !== "application/pdf") {
      return fail(`"${f.name}" isn't an image.`, 400);
    }
    if (f.size > MAX_BYTES) return fail(`"${f.name}" is too large (max 12 MB).`, 413);
  }

  const apiKey = liveKey();
  if (!apiKey) return demo("photos", files.length);

  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) {
    return fail("Those photos are too large together. Remove a page or retake them at lower quality.", 413);
  }
  try {
    const images = await Promise.all(
      files.map(async (f) => ({ mimeType: f.type, data: Buffer.from(await f.arrayBuffer()) })),
    );
    return runParse(apiKey, { kind: "images", images }, "photos", files.length);
  } catch {
    return fail("Couldn't read those photos. Please try again.", 400);
  }
}

/**
 * Parse a menu into structured JSON.
 *  - multipart/form-data with `images` files  -> Gemini vision
 *  - application/json { url }                 -> fetch the page server-side, then Gemini on the text
 * With no AI_API_KEY it returns a canned demo menu (`stub: true`). The key stays server-side.
 */
export async function POST(request: Request) {
  if (!(await requireUser(request))) return fail("Please sign in to scan a menu.", 401);
  const type = request.headers.get("content-type") ?? "";
  return type.includes("application/json") ? handleUrl(request) : handlePhotos(request);
}
