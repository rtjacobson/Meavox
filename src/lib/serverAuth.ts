import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export interface SignedIn {
  user: User;
  /** Supabase client that acts as this user, so row-level security applies to them. */
  db: SupabaseClient;
}

/** Verify the `Authorization: Bearer <access token>` header. Returns null if signed out or invalid. */
export async function requireUser(request: Request): Promise<SignedIn | null> {
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !url || !anon) return null;
  const db = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return { user: data.user, db };
}
