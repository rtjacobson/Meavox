import { supabase } from "./supabase";

/** Fixed point values (the database enforces the same numbers). */
export const POINTS = {
  menu_import: 100,
  real_photo: 25,
  item_edit: 10,
  accessibility_note: 10,
} as const;

export type PointsAction = keyof typeof POINTS;

/**
 * Add a row to the signed-in user's points ledger. Never throws: a failed award
 * must not undo the edit that earned it. Returns the points earned (0 if none).
 */
export async function awardPoints(action: PointsAction): Promise<number> {
  if (!supabase) return 0;
  const { data: sess } = await supabase.auth.getSession();
  const uid = sess.session?.user.id;
  if (!uid) return 0;

  const { data: profile } = await supabase
    .from("profiles")
    .select("city,state,country")
    .eq("id", uid)
    .maybeSingle();

  const { error } = await supabase.from("points_ledger").insert({
    user_id: uid,
    action,
    points: POINTS[action],
    city: profile?.city ?? null,
    state: profile?.state ?? null,
    country: profile?.country ?? "US",
  });
  if (error) {
    console.warn("points not recorded:", error.message);
    return 0;
  }
  return POINTS[action];
}
