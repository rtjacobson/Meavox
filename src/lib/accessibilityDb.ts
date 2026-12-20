import { supabase } from "./supabase";
import { awardPoints } from "./points";

export type NoiseLevel = "quiet" | "moderate" | "loud";
export type LightingVibe = "dim" | "normal" | "bright";
export type SeatingType = "booths" | "spacious_tables" | "outdoor" | "high_chairs";

export const SEATING_TYPES: SeatingType[] = ["booths", "spacious_tables", "outdoor", "high_chairs"];
export const NOTE_MAX = 500;

export interface Accessibility {
  noise_level: NoiseLevel | null;
  seating_type: SeatingType[];
  restroom_notes: string;
  lighting_vibe: LightingVibe | null;
  crowd_notes: string;
  /** null = nobody has said yet. */
  wheelchair_accessible: boolean | null;
}

export interface AccessibilityRecord extends Accessibility {
  updated_at: string;
}

export const EMPTY_ACCESSIBILITY: Accessibility = {
  noise_level: null,
  seating_type: [],
  restroom_notes: "",
  lighting_vibe: null,
  crowd_notes: "",
  wheelchair_accessible: null,
};

export const hasAnyInfo = (a: Accessibility) =>
  !!a.noise_level ||
  a.seating_type.length > 0 ||
  !!a.restroom_notes.trim() ||
  !!a.lighting_vibe ||
  !!a.crowd_notes.trim() ||
  a.wheelchair_accessible !== null;

/** Same content? (Used so re-saving without changes doesn't earn points.) */
export function sameAccessibility(a: Accessibility, b: Accessibility): boolean {
  return (
    a.noise_level === b.noise_level &&
    a.lighting_vibe === b.lighting_vibe &&
    a.wheelchair_accessible === b.wheelchair_accessible &&
    a.restroom_notes.trim() === b.restroom_notes.trim() &&
    a.crowd_notes.trim() === b.crowd_notes.trim() &&
    [...a.seating_type].sort().join() === [...b.seating_type].sort().join()
  );
}

function client() {
  if (!supabase) throw new Error("Supabase isn't connected. Add your anon key to .env.local and restart the dev server.");
  return supabase;
}

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | null =>
  allowed.includes(v as T) ? (v as T) : null;

/** The shared profile for a restaurant, or null if nobody has added one yet. */
export async function loadAccessibility(restaurantId: string): Promise<AccessibilityRecord | null> {
  const { data, error } = await client()
    .from("restaurant_accessibility")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    noise_level: pick(data.noise_level, ["quiet", "moderate", "loud"] as const),
    seating_type: Array.isArray(data.seating_type)
      ? (data.seating_type as unknown[]).filter((s): s is SeatingType => SEATING_TYPES.includes(s as SeatingType))
      : [],
    restroom_notes: typeof data.restroom_notes === "string" ? data.restroom_notes : "",
    lighting_vibe: pick(data.lighting_vibe, ["dim", "normal", "bright"] as const),
    crowd_notes: typeof data.crowd_notes === "string" ? data.crowd_notes : "",
    wheelchair_accessible: typeof data.wheelchair_accessible === "boolean" ? data.wheelchair_accessible : null,
    updated_at: String(data.updated_at ?? ""),
  };
}

/**
 * Save (create or update) the shared profile. Awards the +10 "accessibility_note"
 * points only when the content actually changed. Returns the points earned.
 */
export async function saveAccessibility(
  restaurantId: string,
  next: Accessibility,
  previous: Accessibility | null,
): Promise<{ record: AccessibilityRecord; points: number }> {
  const db = client();
  const { data: sess } = await db.auth.getSession();
  const uid = sess.session?.user.id;
  if (!uid) throw new Error("Please sign in to save accessibility info.");

  const updated_at = new Date().toISOString();
  const row = {
    restaurant_id: restaurantId,
    noise_level: next.noise_level,
    seating_type: next.seating_type,
    restroom_notes: next.restroom_notes.trim() || null,
    lighting_vibe: next.lighting_vibe,
    crowd_notes: next.crowd_notes.trim() || null,
    wheelchair_accessible: next.wheelchair_accessible,
    updated_by: uid,
    updated_at,
  };
  const { error } = await db.from("restaurant_accessibility").upsert(row, { onConflict: "restaurant_id" });
  if (error) throw new Error(error.message);

  const changed = !previous || !sameAccessibility(previous, next);
  const points = changed ? await awardPoints("accessibility_note") : 0;
  return {
    record: {
      ...next,
      restroom_notes: next.restroom_notes.trim(),
      crowd_notes: next.crowd_notes.trim(),
      updated_at,
    },
    points,
  };
}
