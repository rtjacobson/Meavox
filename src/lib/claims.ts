import { supabase } from "./supabase";

export type ClaimStatus = "pending" | "approved" | "rejected";

export interface ClaimRow {
  id: string;
  restaurant_id: string;
  user_id: string;
  business_email: string;
  role_or_note: string | null;
  status: ClaimStatus;
  created_at: string;
  restaurant_name: string | null;
}

function client() {
  if (!supabase) throw new Error("Supabase isn't connected.");
  return supabase;
}

const SETUP_HINT = "Owner claims aren't set up yet. Run the latest supabase/migration.sql in the Supabase SQL Editor.";
function explain(e: { message: string; code?: string }): Error {
  return new Error(e.code === "42P01" || e.code === "PGRST205" || e.code === "42703" ? SETUP_HINT : e.message);
}

/** The signed-in user's most recent claim on this restaurant, or null. */
export async function loadMyClaim(restaurantId: string, userId: string): Promise<{ status: ClaimStatus } | null> {
  const { data, error } = await client()
    .from("owner_claims")
    .select("status")
    .eq("restaurant_id", restaurantId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return null; // table not migrated yet: behave as "no claim"
  return data && data.length > 0 ? { status: data[0].status as ClaimStatus } : null;
}

export async function submitClaim(input: {
  restaurantId: string;
  userId: string;
  businessEmail: string;
  roleOrNote: string;
}): Promise<void> {
  const { error } = await client().from("owner_claims").insert({
    restaurant_id: input.restaurantId,
    user_id: input.userId,
    business_email: input.businessEmail.trim().slice(0, 200),
    role_or_note: input.roleOrNote.trim().slice(0, 500) || null,
    status: "pending",
  });
  if (error) {
    if (error.code === "23505") throw new Error("You already have a pending claim for this restaurant.");
    throw explain(error);
  }
}

/** Admin only: claims awaiting review, oldest first. */
export async function loadPendingClaims(): Promise<ClaimRow[]> {
  const { data, error } = await client()
    .from("owner_claims")
    .select("id, restaurant_id, user_id, business_email, role_or_note, status, created_at, restaurants(name)")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) throw explain(error);
  return ((data ?? []) as unknown as Array<Omit<ClaimRow, "restaurant_name"> & { restaurants: { name: string } | { name: string }[] | null }>).map(
    ({ restaurants, ...c }) => ({
      ...c,
      restaurant_name: (Array.isArray(restaurants) ? restaurants[0]?.name : restaurants?.name) ?? null,
    }),
  );
}

/** Admin only: approve (makes the claimant the owner) or reject a claim. */
export async function reviewClaim(claim: ClaimRow, approve: boolean): Promise<void> {
  const db = client();
  if (approve) {
    const { data, error } = await db
      .from("restaurants")
      .update({ owner_id: claim.user_id, is_claimed: true })
      .eq("id", claim.restaurant_id)
      .select("id");
    if (error) throw explain(error);
    if (!data || data.length === 0) throw new Error("Supabase blocked the ownership change. Make sure you're an admin.");
  }
  const { data, error } = await db
    .from("owner_claims")
    .update({ status: approve ? "approved" : "rejected", reviewed_at: new Date().toISOString() })
    .eq("id", claim.id)
    .select("id");
  if (error) throw explain(error);
  if (!data || data.length === 0) throw new Error("Supabase blocked the review (no row was updated).");
}
