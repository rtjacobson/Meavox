import { createClient } from "@supabase/supabase-js";
import { requireUser } from "@/lib/serverAuth";
import { ImageError, generateFoodImage } from "@/lib/geminiImage";

export const maxDuration = 60;

const BUCKET = "meavox-images";
/** Regular users get this many AI images per restaurant; admins are exempt. */
const AI_IMAGE_CAP = 5;
const LIMIT_MESSAGE = `You've used your ${AI_IMAGE_CAP} AI preview images for this restaurant. Upload a real photo to help other families (+25 pts)!`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `code` tells the client which SQL help to show. */
const fail = (error: string, status: number, code?: "rls-storage" | "rls-update" | "db" | "limit") =>
  Response.json({ error, code }, { status });

function liveKey(): string | null {
  const k = process.env.AI_API_KEY?.trim();
  return k && !/^your_.*_here$/.test(k) ? k : null;
}

/**
 * POST { itemId } — generate ONE photo for a menu item (once), store it in the public
 * `meavox-images` bucket, and save the URL to menu_items.image_url (image_source = 'ai').
 * Returns { imageUrl, reused }. An item that already has a photo is never regenerated.
 */
export async function POST(request: Request) {
  const signedIn = await requireUser(request);
  if (!signedIn) return fail("Please sign in to generate photos.", 401);

  const body = await request.json().catch(() => null);
  const itemId = typeof body?.itemId === "string" ? body.itemId : "";
  if (!UUID.test(itemId)) return fail("Missing or invalid menu item id.", 400);

  const apiKey = liveKey();
  if (!apiKey) return fail("AI_API_KEY isn't set in .env.local, so photos can't be generated yet.", 503);

  // Acts as the signed-in user, so row-level security applies. An optional server-only
  // service-role key (already gated by the sign-in check above) bypasses RLS instead.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const db =
    serviceKey && url ? createClient(url, serviceKey, { auth: { persistSession: false } }) : signedIn.db;

  const { data: item, error: readErr } = await db
    .from("menu_items")
    .select("*") // includes the lock and soft-delete columns once they exist
    .eq("id", itemId)
    .maybeSingle();
  if (readErr) return fail(readErr.message, 500, "db");
  if (!item || item.deleted_at) return fail("That menu item doesn't exist.", 404);
  if (item.image_url) return Response.json({ imageUrl: item.image_url, reused: true });
  // Checked here so a locked item never costs an AI generation. A locked item or photo needs a
  // manager; otherwise the menu lock decides.
  const needsManager = item.is_locked === true || item.photo_locked === true;
  const { data: allowed, error: lockErr } = await signedIn.db.rpc(
    needsManager ? "can_manage_restaurant" : "can_edit_menu",
    { rid: item.restaurant_id },
  );
  if (lockErr) return fail(`Supabase said: ${lockErr.message}`, 500, "db");
  if (allowed !== true) {
    return fail(needsManager ? "This item is locked by the owner." : "This menu is managed by its owner.", 403);
  }

  // Server-side cap: 5 AI images per user per restaurant (counted from the log, so replacing
  // an AI photo with a real one doesn't free up a slot). Admins bypass it.
  // Counted against the restaurant that owns the menu, so linked locations share one quota.
  const { data: owner } = await db
    .from("restaurants")
    .select("menu_source_id")
    .eq("id", String(item.restaurant_id))
    .maybeSingle();
  const restaurantId = String(owner?.menu_source_id ?? item.restaurant_id);
  const { data: prof } = await signedIn.db.from("profiles").select("is_admin").eq("id", signedIn.user.id).maybeSingle();
  const isAdmin = prof?.is_admin === true;
  if (!isAdmin) {
    const { count, error: countErr } = await db
      .from("ai_image_generations")
      .select("id", { count: "exact", head: true })
      .eq("user_id", signedIn.user.id)
      .eq("restaurant_id", restaurantId);
    if (countErr) return fail(`Supabase said: ${countErr.message}`, 500, "db");
    if ((count ?? 0) >= AI_IMAGE_CAP) return fail(LIMIT_MESSAGE, 429, "limit");
  }

  let image;
  try {
    image = await generateFoodImage(apiKey, String(item.name), String(item.description ?? ""));
  } catch (e) {
    if (e instanceof ImageError) return fail(e.message, e.status);
    console.error("generate-item-image failed:", e instanceof Error ? e.message : "unknown error");
    return fail("Something went wrong generating that photo.", 500);
  }

  const ext = image.mimeType.includes("jpeg") ? "jpg" : image.mimeType.includes("webp") ? "webp" : "png";
  const path = `items/${itemId}.${ext}`;
  const { error: upErr } = await db.storage
    .from(BUCKET)
    .upload(path, image.data, { contentType: image.mimeType, upsert: false });
  // "Already exists" just means an earlier attempt uploaded but didn't save the URL — reuse it.
  const duplicate = upErr && /already exists|duplicate/i.test(upErr.message);
  if (upErr && !duplicate) {
    console.error("generate-item-image upload failed:", upErr.message);
    return fail(`Supabase Storage said: ${upErr.message}`, 500, "rls-storage");
  }

  const imageUrl = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  // Saved as the signed-in user (never the service key), so locks apply and history names them.
  // RLS-blocked updates return no error but zero rows, so ask for the row back.
  const { data: updated, error: updErr } = await signedIn.db
    .from("menu_items")
    .update({ image_url: imageUrl, image_source: "ai" })
    .eq("id", itemId)
    .select("id");
  if (updErr) return fail(`Supabase said: ${updErr.message}`, 500, "rls-update");
  if (!updated || updated.length === 0) {
    return fail("Supabase blocked saving the photo URL (no row was updated).", 500, "rls-update");
  }

  // Log it (admins too, for the record). The photo is saved, so a logging hiccup must not fail the request.
  const { error: logErr } = await db
    .from("ai_image_generations")
    .insert({ user_id: signedIn.user.id, restaurant_id: restaurantId, menu_item_id: itemId });
  if (logErr) console.error("generate-item-image: couldn't log generation:", logErr.message);

  return Response.json({ imageUrl, reused: false });
}
