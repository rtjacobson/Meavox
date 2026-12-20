import { supabase } from "./supabase";

export const REPORT_REASONS = [
  { value: "wrong_photo", label: "Wrong photo" },
  { value: "incorrect_info", label: "Incorrect price/info" },
  { value: "closed", label: "Closed location" },
  { value: "other", label: "Other" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export const reasonLabel = (v: string) => REPORT_REASONS.find((r) => r.value === v)?.label ?? v;

function client() {
  if (!supabase) throw new Error("Supabase isn't connected.");
  return supabase;
}

const SETUP_HINT = "Reports aren't set up yet. Run the latest supabase/migration.sql in the Supabase SQL Editor.";
function explain(e: { message: string; code?: string }): Error {
  return new Error(e.code === "42P01" || e.code === "PGRST205" ? SETUP_HINT : e.message);
}

export async function submitReport(input: {
  userId: string;
  restaurantId: string;
  menuItemId?: string | null;
  reason: ReportReason;
  note: string;
}): Promise<void> {
  const { error } = await client().from("reports").insert({
    user_id: input.userId,
    restaurant_id: input.restaurantId,
    menu_item_id: input.menuItemId ?? null,
    reason: input.reason,
    note: input.note.trim().slice(0, 500) || null,
  });
  if (error) throw explain(error);
}

export async function submitFeedback(input: {
  userId?: string | null;
  message: string;
  contact: string;
  page: string;
}): Promise<void> {
  const { error } = await client()
    .from("feedback")
    .insert({
      user_id: input.userId ?? null,
      message: input.message.trim().slice(0, 2000),
      contact: input.contact.trim().slice(0, 200) || null,
      page: input.page.slice(0, 300) || null,
    });
  if (error) throw explain(error);
}

export interface ReportRow {
  id: string;
  restaurant_id: string;
  menu_item_id: string | null;
  reason: string;
  note: string | null;
  created_at: string;
  restaurant_name: string | null;
  item_name: string | null;
}
export interface FeedbackRow {
  id: string;
  message: string;
  contact: string | null;
  page: string | null;
  created_at: string;
}

/** Admin only (RLS returns nothing for anyone else). */
export async function loadReports(): Promise<ReportRow[]> {
  const { data, error } = await client()
    .from("reports")
    .select("id,restaurant_id,menu_item_id,reason,note,created_at,restaurants(name),menu_items(name)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw explain(error);
  return (data ?? []).map((r) => {
    const rest = r.restaurants as unknown as { name: string } | { name: string }[] | null;
    const item = r.menu_items as unknown as { name: string } | { name: string }[] | null;
    const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? (v[0] ?? null) : v);
    return {
      id: r.id,
      restaurant_id: r.restaurant_id,
      menu_item_id: r.menu_item_id,
      reason: r.reason,
      note: r.note,
      created_at: r.created_at,
      restaurant_name: one(rest)?.name ?? null,
      item_name: one(item)?.name ?? null,
    };
  });
}

export async function loadFeedback(): Promise<FeedbackRow[]> {
  const { data, error } = await client()
    .from("feedback")
    .select("id,message,contact,page,created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw explain(error);
  return data ?? [];
}

export async function deleteModeration(table: "reports" | "feedback", id: string): Promise<void> {
  const { error } = await client().from(table).delete().eq("id", id);
  if (error) throw explain(error);
}
