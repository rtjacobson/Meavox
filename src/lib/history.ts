import { supabase } from "./supabase";

export type HistoryAction = "create" | "update" | "soft_delete" | "restore";

export interface HistoryEntry {
  id: number;
  item_id: string;
  restaurant_id: string;
  restaurant_name: string;
  action: HistoryAction;
  /** "You", "System" or a masked public name. */
  changed_by_name: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown>;
  created_at: string;
  /** Whether the item is deleted right now. */
  item_deleted: boolean;
}

export const HISTORY_PAGE = 30;

function client() {
  if (!supabase) throw new Error("Supabase isn't connected.");
  return supabase;
}

const SETUP_HINT = "History isn't set up yet. Run supabase/history_and_locking.sql in the Supabase SQL Editor.";
const explain = (e: { message: string; code?: string }) =>
  new Error(e.code === "PGRST202" || e.code === "42883" ? SETUP_HINT : e.message);

/** Newest first. Without a restaurant id this is every restaurant, which only admins may read. */
export async function loadHistory(args: {
  restaurantId?: string;
  deletedOnly: boolean;
  beforeId?: number;
}): Promise<HistoryEntry[]> {
  const { data, error } = await client().rpc("menu_item_history", {
    p_restaurant_id: args.restaurantId ?? null,
    p_deleted_only: args.deletedOnly,
    p_before_id: args.beforeId ?? null,
    p_limit: HISTORY_PAGE,
  });
  if (error) throw explain(error);
  return (data ?? []) as HistoryEntry[];
}

/** Restore a deleted item or reverse one change (owner or admin; the database enforces it). */
export async function undoChange(historyId: number): Promise<void> {
  const { error } = await client().rpc("undo_menu_change", { p_history_id: historyId });
  if (error) throw explain(error);
}
