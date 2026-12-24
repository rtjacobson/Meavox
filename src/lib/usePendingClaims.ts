"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { useAuth } from "./auth";

/** Number of owner claims awaiting review. Always 0 for non-admins (no query is made). */
export function usePendingClaims(): number {
  const { isAdmin } = useAuth();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!isAdmin || !supabase) return;
    let cancelled = false;
    supabase
      .from("owner_claims")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .then(({ count: n, error }) => {
        if (!cancelled) setCount(error ? 0 : (n ?? 0));
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);
  return isAdmin ? count : 0;
}
