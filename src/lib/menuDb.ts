import { supabase } from "./supabase";
import type { DietaryTag, ImageSource, MenuItem } from "./types";
import type { ParsedItem } from "./parsedMenu";
import { awardPoints } from "./points";
import { VALID_TAGS } from "./dietary";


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

/**
 * Linked locations (chains) point at a root restaurant via `menu_source_id` and share its menu,
 * photos and AI-image quota. Sensory/accessibility profiles stay per `restaurant.id`.
 */
export const effectiveMenuRestaurantId = (r: { id: string; menu_source_id?: string | null }): string =>
  r.menu_source_id ?? r.id;

/** Google Places details saved on a restaurant. All optional: older restaurants have none. */
export interface PlaceInfo {
  latitude: number;
  longitude: number;
  googlePlaceId: string | null;
  googleMapsUrl: string | null;
}

const placeColumns = (p?: PlaceInfo | null) =>
  p ? { latitude: p.latitude, longitude: p.longitude, google_place_id: p.googlePlaceId, google_maps_url: p.googleMapsUrl } : {};

/** True when Postgres/PostgREST says a column doesn't exist yet (the Places migration hasn't been run). */
const isMissingColumn = (e: { message: string; code?: string }) =>
  e.code === "42703" || e.code === "PGRST204" || /column .* (does not exist|in the schema cache)/i.test(e.message);

export interface RootRestaurant {
  id: string;
  name: string;
  address: string;
}

/** Lowercase, drop apostrophes, turn other punctuation into spaces. "McDonald's - Main St." -> "mcdonalds main st" */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/['\u2019`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Best root restaurant whose name equals (or contains, on word boundaries) the typed name. */
export function findMatchingRoot(name: string, roots: RootRestaurant[]): RootRestaurant | null {
  const n = normalizeName(name);
  if (n.length < 3) return null;
  let best: RootRestaurant | null = null;
  let bestScore = 0;
  for (const r of roots) {
    const m = normalizeName(r.name);
    if (m.length < 3) continue;
    let score = 0;
    if (m === n) score = 3;
    else if (Math.min(m.length, n.length) >= 4 && (` ${n} `.includes(` ${m} `) || ` ${m} `.includes(` ${n} `))) {
      score = 2 - Math.abs(m.length - n.length) / 1000;
    }
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/** All root restaurants (not linked locations). Returns [] if the column isn't migrated yet. */
export async function loadRootRestaurants(includeTest = false): Promise<RootRestaurant[]> {
  let q = client().from("restaurants").select("id, name, address").is("menu_source_id", null);
  if (!includeTest) q = q.eq("is_test", false);
  const { data, error } = await q.limit(2000);
  if (error) return [];
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ""),
    address: typeof r.address === "string" ? r.address : "",
  }));
}

/** Create another location that shares `rootId`'s menu and photos. Returns the new restaurant id. */
export async function createLinkedLocation(args: {
  rootId: string;
  name: string;
  address: string;
  place?: PlaceInfo | null;
}): Promise<string> {
  const db = client();
  // Always point at the root, even if handed a linked location.
  const { data: src, error: srcErr } = await db
    .from("restaurants")
    .select("id, menu_source_id")
    .eq("id", args.rootId)
    .maybeSingle();
  if (srcErr) fail(srcErr);
  if (!src) throw new DbError("That restaurant no longer exists.", "missing-root");
  const base = {
    name: args.name.trim(),
    address: args.address.trim() || null,
    menu_source_id: effectiveMenuRestaurantId({ id: String(src.id), menu_source_id: src.menu_source_id as string | null }),
  };
  const insert = (row: Record<string, unknown>) => db.from("restaurants").insert(row).select("id").single();
  let { data, error } = await insert({ ...base, ...placeColumns(args.place) });
  if (error && args.place && isMissingColumn(error)) ({ data, error } = await insert(base));
  if (error) fail(error);
  return String(data!.id);
}

type Row = Record<string, unknown>;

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
  /** Google Places match for the address the user confirmed, if any. */
  place?: PlaceInfo | null;
}): Promise<PublishResult> {
  const db = client();
  const name = args.restaurantName.trim();
  const address = args.address.trim();

  let restaurantId = args.knownRestaurantId;
  let existed = !!restaurantId;
  let menuRestaurantId: string | undefined;

  if (!restaurantId) {
    let q = db.from("restaurants").select("id, menu_source_id").ilike("name", name.replace(/[\\%_]/g, "\\$&"));
    q = address ? q.eq("address", address) : q.is("address", null);
    const { data, error } = await q.limit(1);
    if (error) fail(error);
    if (data && data.length > 0) {
      restaurantId = String(data[0].id);
      menuRestaurantId = effectiveMenuRestaurantId({ id: restaurantId, menu_source_id: data[0].menu_source_id as string | null });
      existed = true;
    }
  }

  // Same Google place already saved (e.g. the address was worded differently)? Treat it as the same restaurant.
  if (!restaurantId && args.place?.googlePlaceId) {
    const { data, error } = await db
      .from("restaurants")
      .select("id, menu_source_id")
      .eq("google_place_id", args.place.googlePlaceId)
      .limit(1);
    if (!error && data && data.length > 0) {
      restaurantId = String(data[0].id);
      menuRestaurantId = effectiveMenuRestaurantId({ id: restaurantId, menu_source_id: data[0].menu_source_id as string | null });
      existed = true;
    }
  }

  if (!restaurantId) {
    const base = { name, address: address || null };
    const insert = (row: Record<string, unknown>) => db.from("restaurants").insert(row).select("id").single();
    let { data, error } = await insert({ ...base, ...placeColumns(args.place) });
    if (error && args.place && isMissingColumn(error)) ({ data, error } = await insert(base));
    if (error) fail(error);
    restaurantId = String(data!.id);
  } else if (existed && !args.addToExisting) {
    menuRestaurantId ??= await menuIdFor(restaurantId);
    const { count, error } = await db
      .from("menu_items")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", menuRestaurantId)
      .eq("is_active", true);
    if (error) fail(error);
    if ((count ?? 0) > 0) return { status: "exists", restaurantId, itemCount: count ?? 0 };
  }

  menuRestaurantId ??= await menuIdFor(restaurantId);
  const rows = args.items.map((it) => ({
    restaurant_id: menuRestaurantId,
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

/** The restaurant whose menu this id uses (itself unless it's a linked location). */
async function menuIdFor(id: string): Promise<string> {
  const { data } = await client().from("restaurants").select("id, menu_source_id").eq("id", id).maybeSingle();
  return data ? effectiveMenuRestaurantId({ id, menu_source_id: data.menu_source_id as string | null }) : id;
}

/** Ownership state of the restaurant whose menu is shown (the root, for a linked location). */
export interface Ownership {
  /** Restaurant id that owns the menu, claim and lock. */
  restaurantId: string;
  ownerId: string | null;
  isClaimed: boolean;
  isLocked: boolean;
}

export async function loadRestaurantMenu(id: string): Promise<{
  restaurant: { name: string; address: string; mapsUrl: string | null; isTest: boolean };
  ownership: Ownership;
  items: MenuItem[];
  /** Set when this is a linked location: the root restaurant whose menu & photos it shares. */
  menuSource: { id: string; name: string } | null;
  /** For a root restaurant: how many other locations share its menu. */
  linkedCount: number;
} | null> {
  const db = client();
  const { data: r, error: rErr } = await db.from("restaurants").select("*").eq("id", id).maybeSingle();
  if (rErr?.code === "22P02") return null; // not a valid uuid -> no such restaurant
  if (rErr) fail(rErr);
  if (!r) return null;

  const menuId = effectiveMenuRestaurantId({ id, menu_source_id: (r as Row).menu_source_id as string | null | undefined });
  let menuSource: { id: string; name: string } | null = null;
  let linkedCount = 0;
  let ownerRow: Row = r as Row;
  if (menuId !== id) {
    const { data: root } = await db.from("restaurants").select("*").eq("id", menuId).maybeSingle();
    if (root) ownerRow = root as Row;
    menuSource = { id: menuId, name: String((root as Row | null)?.name ?? "the main restaurant") };
  } else {
    const { count } = await db
      .from("restaurants")
      .select("id", { count: "exact", head: true })
      .eq("menu_source_id", id);
    linkedCount = count ?? 0;
  }

  const { data: rows, error } = await db
    .from("menu_items")
    .select("*")
    .eq("restaurant_id", menuId)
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
      price: m.price == null ? null : Number(m.price),
      tags,
      image_source: m.image_source === "owner" || m.image_source === "community" ? m.image_source : "ai",
      image_url: typeof m.image_url === "string" && m.image_url ? m.image_url : null,
      category,
      isDrink: /drink|beverage/i.test(category),
      isLocked: m.is_locked === true,
      photoLocked: m.photo_locked === true,
      priceLocked: m.price_locked === true,
    };
  });

  const rr = r as Row;
  return {
    restaurant: {
      name: String(rr.name ?? "Restaurant"),
      address: typeof rr.address === "string" ? rr.address : "",
      mapsUrl: typeof rr.google_maps_url === "string" && rr.google_maps_url ? rr.google_maps_url : null,
      isTest: rr.is_test === true,
    },
    ownership: {
      restaurantId: menuId,
      ownerId: typeof ownerRow.owner_id === "string" ? ownerRow.owner_id : null,
      isClaimed: ownerRow.is_claimed === true,
      isLocked: ownerRow.is_locked === true,
    },
    items,
    menuSource,
    linkedCount,
  };
}

const IMAGE_BUCKET = "meavox-images";

export interface ItemEdits {
  name: string;
  description: string;
  price: number | null;
  category: string;
  tags: DietaryTag[];
}

const sameEdits = (a: ItemEdits, b: ItemEdits) =>
  a.name.trim() === b.name.trim() &&
  a.description.trim() === b.description.trim() &&
  a.price === b.price &&
  a.category.trim() === b.category.trim() &&
  [...a.tags].sort().join() === [...b.tags].sort().join();

/** The error for an item update that matched no row: the item's lock, if it has one, else `message`. */
async function blockedItemError(id: string, message: string): Promise<DbError> {
  // Errors (e.g. the column isn't migrated yet) leave `data` null, so the original message stands.
  const { data } = await client().from("menu_items").select("is_locked").eq("id", id).maybeSingle();
  return data?.is_locked === true
    ? new DbError("This item is locked by the owner.", "locked")
    : new DbError(message, "rls-update");
}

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
    throw await blockedItemError(id, "Supabase blocked saving the changes (no row was updated).");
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
  /** 'owner' for official photos uploaded by the verified owner. */
  source: ImageSource = "community",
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
    .update({ image_url: url, image_source: source })
    .eq("id", id)
    .select("id");
  if (error) fail(error);
  if (!data || data.length === 0) {
    throw await blockedItemError(id, "Supabase blocked saving the photo URL (no row was updated).");
  }
  const points = source === "community" && previousSource === "ai" ? await awardPoints("real_photo") : 0;
  return { url, points };
}

/** Owner or admin (row-level security and a trigger enforce it): lock or unlock the menu for public edits. */
export async function setRestaurantLocked(id: string, isLocked: boolean): Promise<void> {
  const { data, error } = await client().from("restaurants").update({ is_locked: isLocked }).eq("id", id).select("id");
  if (error) fail(error);
  if (!data || data.length === 0) throw new DbError("Supabase blocked the change (no row was updated).", "rls-update");
}

const LOCK_COLUMNS = { isLocked: "is_locked", photoLocked: "photo_locked", priceLocked: "price_locked" } as const;
export type ItemLock = keyof typeof LOCK_COLUMNS;

/** Owner or admin (the database enforces it): lock or unlock an item, its photo or its price. */
export async function setItemLock(id: string, lock: ItemLock, locked: boolean): Promise<void> {
  const { data, error } = await client()
    .from("menu_items")
    .update({ [LOCK_COLUMNS[lock]]: locked })
    .eq("id", id)
    .select("id");
  if (error) fail(error);
  if (!data || data.length === 0) throw new DbError("Supabase blocked the change (no row was updated).", "rls-update");
}

/** Hide an item from the menu. It stays in the history, where the owner or an admin can restore it. */
export async function softDeleteMenuItem(id: string): Promise<void> {
  const { error } = await client().rpc("soft_delete_menu_item", { p_item_id: id });
  if (error) fail(error);
}

/** Admin only: mark or unmark a restaurant as a hidden test record. */
export async function setRestaurantTest(id: string, isTest: boolean): Promise<void> {
  const { data, error } = await client().from("restaurants").update({ is_test: isTest }).eq("id", id).select("id");
  if (error) fail(error);
  if (!data || data.length === 0) throw new DbError("Supabase blocked the change (no row was updated).", "rls-update");
}

/** Admin only (row-level security enforces it): delete a restaurant and, with it, its menu items. */
export async function deleteRestaurant(id: string): Promise<void> {
  const { data, error } = await client().from("restaurants").delete().eq("id", id).select("id");
  if (error) fail(error);
  if (!data || data.length === 0) {
    throw new DbError("Supabase blocked the delete. Run the Step 6 admin SQL and make sure your account is an admin.", "rls-delete");
  }
}
