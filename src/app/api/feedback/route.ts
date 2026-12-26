import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { categoryLabel, isFeedbackCategory } from "@/lib/feedbackCategories";
import { notifyFeedback } from "@/lib/feedbackNotify";
import { REPORT_REASONS, reasonLabel } from "@/lib/moderation";
import { requireUser } from "@/lib/serverAuth";

/** Covers the Sheets and email calls that run after the response. */
export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

// Best-effort spam guard (per server instance): every accepted submission sends an email.
const WINDOW_MS = 10 * 60 * 1000;
const LIMIT = 8;
const recent = new Map<string, number[]>();
function rateLimited(request: Request): boolean {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const now = Date.now();
  if (recent.size > 1000) recent.clear();
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= LIMIT) return true;
  recent.set(ip, [...hits, now]);
  return false;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Insert with the newer columns, falling back without them if the migration hasn't been run yet. */
async function save(db: SupabaseClient, table: "feedback" | "reports", base: object, extra: object) {
  const { error } = await db.from(table).insert({ ...base, ...extra });
  if (error?.code !== "PGRST204" && error?.code !== "42703") return error;
  console.warn(`[feedback] ${table} is missing new columns; run supabase/migration.sql.`, error.message);
  return (await db.from(table).insert(base)).error;
}

async function nameOf(db: SupabaseClient, table: "restaurants" | "menu_items", id: string | null): Promise<string> {
  if (!id) return "";
  const { data } = await db.from(table).select("name").eq("id", id).maybeSingle();
  return typeof data?.name === "string" ? data.name : "";
}

/**
 * POST { kind: "feedback" | "report", category, message, contact?, page?, restaurantId?, menuItemId?, reason? }
 * Saves to Supabase (source of truth), then logs to Google Sheets and emails support in the background.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || !isFeedbackCategory(body.category)) return fail("Pick a category.", 400);
  if (rateLimited(request)) return fail("Too many messages at once. Please try again in a few minutes.", 429);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return fail("Supabase isn't connected.", 503);

  const signedIn = await requireUser(request);
  const db = signedIn?.db ?? createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const userId = signedIn?.user.id ?? null;

  const origin = new URL(request.url).origin;
  const rawPage = str(body.page, 300);
  const parsed = rawPage.startsWith("/") ? new URL(rawPage, origin) : null;
  const path = parsed?.origin === origin ? parsed.pathname : "";

  const isReport = body.kind === "report";
  const restaurantId = uuid(body.restaurantId) ?? uuid(/^\/r\/([^/]+)/.exec(path)?.[1]);
  const menuItemId = uuid(body.menuItemId);
  const contact = str(body.contact, 200);
  const userEmail = signedIn?.user.email ?? (EMAIL.test(contact) ? contact : "");
  const message = str(body.message, isReport ? 500 : 2000);
  const reason = REPORT_REASONS.find((r) => r.value === body.reason)?.value;

  const id = crypto.randomUUID();
  let error;
  if (isReport) {
    if (!userId) return fail("Sign in to report a problem.", 401);
    if (!restaurantId || !reason) return fail("Pick what's wrong.", 400);
    error = await save(
      db,
      "reports",
      { id, user_id: userId, restaurant_id: restaurantId, menu_item_id: menuItemId, reason, note: message || null },
      { category: body.category, page: path || null, contact: userEmail || null },
    );
  } else {
    if (!message) return fail("Write a message first.", 400);
    error = await save(
      db,
      "feedback",
      { id, user_id: userId, message, contact: contact || userEmail || null, page: path || null },
      { category: body.category, restaurant_id: restaurantId, menu_item_id: menuItemId },
    );
  }
  if (error) {
    console.error("[feedback] Supabase insert failed:", error);
    return fail("Couldn't send that. Please try again.", 500);
  }

  const timestamp = new Date().toISOString();
  after(async () => {
    const [restaurantName, itemName] = await Promise.all([
      nameOf(db, "restaurants", restaurantId),
      nameOf(db, "menu_items", menuItemId),
    ]);
    const context = [
      restaurantId && `Restaurant: ${restaurantName || restaurantId}`,
      menuItemId && `Dish: ${itemName || menuItemId}`,
      isReport && reason && `Report reason: ${reasonLabel(reason)}`,
    ]
      .filter(Boolean)
      .join(" · ");
    await notifyFeedback({
      timestamp,
      category: categoryLabel(body.category),
      message,
      context,
      pageUrl: path ? origin + path : "",
      userEmail,
      userId: userId ?? "",
      supabaseId: id,
      restaurantName,
    });
  });

  return Response.json({ ok: true });
}
