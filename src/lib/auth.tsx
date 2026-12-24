"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";

interface AuthState {
  user: User | null;
  /** True until the saved session (if any) has been read. */
  loading: boolean;
  /** The signed-in user's profile display name (null while loading or if empty). */
  displayName: string | null;
  /** True for admin accounts (profiles.is_admin). Only hides UI; the server and RLS enforce it. */
  isAdmin: boolean;
  /** False while the signed-in user's profile (and so is_admin) is still loading. */
  profileReady: boolean;
  /** Lets the profile page update the name shown in the top bar right after saving. */
  setDisplayName: (name: string | null) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  displayName: null,
  isAdmin: false,
  profileReady: false,
  setDisplayName: () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!supabase);
  const [named, setNamed] = useState<{ uid: string; name: string | null; admin: boolean } | null>(null);
  const uid = user?.id;

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setUser(data.session?.user ?? null);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  // Load the profile display name whenever the signed-in user changes.
  useEffect(() => {
    if (!supabase || !uid) return;
    let cancelled = false;
    const db = supabase;
    (async () => {
      let res = await db.from("profiles").select("display_name,is_admin").eq("id", uid).maybeSingle();
      // is_admin doesn't exist until the Step 6 SQL has run: fall back to just the name.
      if (res.error) res = (await db.from("profiles").select("display_name").eq("id", uid).maybeSingle()) as typeof res;
      if (cancelled) return;
      const row = res.data as { display_name?: string | null; is_admin?: boolean } | null;
      setNamed({ uid, name: row?.display_name?.trim() || null, admin: row?.is_admin === true });
    })();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const displayName = uid && named?.uid === uid ? named.name : null;
  const isAdmin = !!uid && named?.uid === uid && named.admin;
  const profileReady = !loading && (!uid || named?.uid === uid);
  const setDisplayName = (name: string | null) =>
    uid && setNamed({ uid, name: name?.trim() || null, admin: named?.uid === uid && named.admin });

  const signOut = async () => {
    await supabase?.auth.signOut();
  };

  return <AuthContext.Provider value={{ user, loading, displayName, isAdmin, profileReady, setDisplayName, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Authorization header for our own API routes (they verify the Supabase session server-side). */
export async function authHeader(): Promise<Record<string, string>> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  return data.session ? { authorization: `Bearer ${data.session.access_token}` } : {};
}
