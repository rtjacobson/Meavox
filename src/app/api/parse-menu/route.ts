import type { ParseMenuResponse } from "@/lib/parsedMenu";
import { MAX_PAGES } from "@/lib/parsedMenu";
import { ParseError, parseMenuWithGemini, type MenuInput } from "@/lib/geminiParse";
import { PageError, extractMenuText, fetchMenuPage, parseMenuUrl } from "@/lib/fetchMenuPage";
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

/** POST { url } — fetch a menu web page (or PDF) server-side and parse it. */
async function handleUrl(request: Request) {
  const body = await request.json().catch(() => null);
  const raw = typeof body?.url === "string" ? body.url : "";
  if (!raw.trim()) return fail("Paste a menu web address first.", 400);

  try {
    parseMenuUrl(raw); // reject bad/internal addresses before doing anything else
    const apiKey = liveKey();
    if (!apiKey) return demo("url", 1);

    const page = await fetchMenuPage(raw);
    const input: MenuInput =
      page.kind === "pdf"
        ? { kind: "images", images: [{ mimeType: "application/pdf", data: page.data }] }
        : { kind: "text", text: extractMenuText(page.html) };
    return runParse(apiKey, input, "url", 1);
  } catch (e) {
    if (e instanceof PageError) return fail(e.message, e.status);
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
