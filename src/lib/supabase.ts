import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** True when .env.local has a real anon key (not the example placeholder). */
export const supabaseConfigured =
  !!url && !!anonKey && anonKey !== "your_anon_key_here";

/** Browser-safe Supabase client (anon key only). Null until .env.local is set up. */
export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, anonKey!)
  : null;
