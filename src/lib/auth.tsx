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
  /** Lets the profile page update the name shown in the top bar right after saving. */
  setDisplayName: (name: string | null) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  displayName: null,
  setDisplayName: () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!supabase);
  const [named, setNamed] = useState<{ uid: string; name: string | null } | null>(null);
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
    supabase
      .from("profiles")
      .select("display_name")
      .eq("id", uid)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setNamed({ uid, name: data?.display_name?.trim() || null });
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const displayName = uid && named?.uid === uid ? named.name : null;
  const setDisplayName = (name: string | null) => uid && setNamed({ uid, name: name?.trim() || null });

  const signOut = async () => {
    await supabase?.auth.signOut();
  };

  return <AuthContext.Provider value={{ user, loading, displayName, setDisplayName, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Authorization header for our own API routes (they verify the Supabase session server-side). */
export async function authHeader(): Promise<Record<string, string>> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  return data.session ? { authorization: `Bearer ${data.session.access_token}` } : {};
}
