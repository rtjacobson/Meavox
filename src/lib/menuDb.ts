import { supabase } from "./supabase";
import type { DietaryTag, ImageSource, MenuItem } from "./types";
import type { ParsedItem } from "./parsedMenu";
import { awardPoints } from "./points";

const VALID_TAGS: DietaryTag[] = ["GF", "V", "VG", "Spicy"];

export class DbError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

function client() {
  if (!supabase) {
    throw new DbError("Supabase isn't connected. Add your anon key to .env.local and restart the dev server.", "no-client");
  }
  return supabase;
}

const fail = (e: { message: string; code?: string }): never => {
  throw new DbError(e.message, e.code);
};

export type PublishResult =
  | { status: "published"; restaurantId: string; points: number }
  | { status: "exists"; restaurantId: string; itemCount: number };

/**
 * Save a restaurant (reusing it if the same name + address already exists)
 * and its menu items. Returns "exists" instead of silently duplicating a menu
 * unless `addToExisting` is set.
 */
export async function publishMenu(args: {
  restaurantName: string;
  address: string;
  items: ParsedItem[];
  /** Reuse this restaurant id (set after a partial failure so a retry doesn't duplicate it). */
  knownRestaurantId?: string;
  addToExisting?: boolean;
}): Promise<PublishResult> {
  const db = client();
  const name = args.restaurantName.trim();
  const address = args.address.trim();

  let restaurantId = args.knownRestaurantId;
  let existed = !!restaurantId;

  if (!restaurantId) {
    let q = db.from("restaurants").select("id").ilike("name", name.replace(/[\\%_]/g, "\\$&"));
    q = address ? q.eq("address", address) : q.is("address", null);
    const { data, error } = await q.limit(1);
    if (error) fail(error);
    if (data && data.length > 0) {
      restaurantId = String(data[0].id);
      existed = true;
    }
  }

  if (!restaurantId) {
    const { data, error } = await db
      .from("restaurants")
      .insert({ name, address: address || null })
      .select("id")
      .single();
    if (error) fail(error);
    restaurantId = String(data!.id);
  } else if (existed && !args.addToExisting) {
    const { count, error } = await db
      .from("menu_items")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurantId)
      .eq("is_active", true);
    if (error) fail(error);
    if ((count ?? 0) > 0) return { status: "exists", restaurantId, itemCount: count ?? 0 };
  }

  const rows = args.items.map((it) => ({
    restaurant_id: restaurantId,
    name: it.name.trim(),
    description: it.description.trim() || null,
    price: it.price,
    category: it.category.trim() || null,
    dietary_tags: it.tags,
    image_source: "ai",
    is_active: true,
  }));
  const { error } = await db.from("menu_items").insert(rows);
  if (error) {
    // Hand the id back via the error so a retry reuses this restaurant.
    const err = new DbError(error.message, error.code);
    (err as DbError & { restaurantId?: string }).restaurantId = restaurantId;
    throw err;
  }
  const points = await awardPoints("menu_import");
  return { status: "published", restaurantId, points };
}

type Row = Record<string, unknown>;

export async function loadRestaurantMenu(id: string): Promise<{
  restaurant: { name: string; address: string };
  items: MenuItem[];
} | null> {
  const db = client();
  const { data: r, error: rErr } = await db.from("restaurants").select("*").eq("id", id).maybeSingle();
  if (rErr?.code === "22P02") return null; // not a valid uuid -> no such restaurant
  if (rErr) fail(rErr);
  if (!r) return null;

  const { data: rows, error } = await db
    .from("menu_items")
    .select("*")
    .eq("restaurant_id", id)
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  if (error) fail(error);

  const items: MenuItem[] = ((rows ?? []) as Row[]).map((m) => {
    const category = typeof m.category === "string" && m.category.trim() ? m.category : "Menu";
    const tags = Array.isArray(m.dietary_tags)
      ? (m.dietary_tags as unknown[]).filter((t): t is DietaryTag => VALID_TAGS.includes(t as DietaryTag))
      : [];
    return {
      id: String(m.id),
      name: String(m.name ?? ""),
      description: typeof m.description === "string" ? m.description : "",
      price: Number(m.price ?? 0),
      tags,
      image_source: m.image_source === "owner" || m.image_source === "community" ? m.image_source : "ai",
      image_url: typeof m.image_url === "string" && m.image_url ? m.image_url : null,
      category,
      isDrink: /drink|beverage/i.test(category),
    };
  });

  const rr = r as Row;
  return {
    restaurant: {
      name: String(rr.name ?? "Restaurant"),
      address: typeof rr.address === "string" ? rr.address : "",
    },
    items,
  };
}

const IMAGE_BUCKET = "meavox-images";

export interface ItemEdits {
  name: string;
  description: string;
  price: number;
  category: string;
  tags: DietaryTag[];
}

const sameEdits = (a: ItemEdits, b: ItemEdits) =>
  a.name.trim() === b.name.trim() &&
  a.description.trim() === b.description.trim() &&
  a.price === b.price &&
  a.category.trim() === b.category.trim() &&
  [...a.tags].sort().join() === [...b.tags].sort().join();

/**
 * Save edited text fields. Throws if RLS blocked it (zero rows updated).
 * Returns the points earned (+10 only when something actually changed from `original`).
 */
export async function updateMenuItem(id: string, e: ItemEdits, original: ItemEdits): Promise<number> {
  const { data, error } = await client()
    .from("menu_items")
    .update({
      name: e.name.trim(),
      description: e.description.trim() || null,
      price: e.price,
      category: e.category.trim() || null,
      dietary_tags: e.tags,
    })
    .eq("id", id)
    .select("id");
  if (error) fail(error);
  if (!data || data.length === 0) {
    throw new DbError("Supabase blocked saving the changes (no row was updated).", "rls-update");
  }
  return sameEdits(e, original) ? 0 : awardPoints("item_edit");
}

/**
 * Upload a real photo and point the item at it (image_source = 'community').
 * Returns the public URL and the points earned (+25 when it replaces an AI preview).
 */
export async function replaceItemPhoto(
  id: string,
  photo: Blob,
  previousSource: ImageSource,
): Promise<{ url: string; points: number }> {
  const db = client();
  const ext = photo.type.includes("png") ? "png" : photo.type.includes("webp") ? "webp" : "jpg";
  // Unique path per upload: replacing needs only INSERT on storage, never UPDATE/upsert.
  const path = `items/${id}-${Date.now()}.${ext}`;
  const { error: upErr } = await db.storage
    .from(IMAGE_BUCKET)
    .upload(path, photo, { contentType: photo.type || "image/jpeg", upsert: false });
  if (upErr) throw new DbError(`Supabase Storage said: ${upErr.message}`, "rls-storage");
  const url = db.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
  const { data, error } = await db
    .from("menu_items")
    .update({ image_url: url, image_source: "community" })
    .eq("id", id)
    .select("id");
  if (error) fail(error);
  if (!data || data.length === 0) {
    throw new DbError("Supabase blocked saving the photo URL (no row was updated).", "rls-update");
  }
  const points = previousSource === "ai" ? await awardPoints("real_photo") : 0;
  return { url, points };
}

/** Admin only (row-level security enforces it): delete a restaurant and, with it, its menu items. */
export async function deleteRestaurant(id: string): Promise<void> {
  const { data, error } = await client().from("restaurants").delete().eq("id", id).select("id");
  if (error) fail(error);
  if (!data || data.length === 0) {
    throw new DbError("Supabase blocked the delete. Run the Step 6 admin SQL and make sure your account is an admin.", "rls-delete");
  }
}
