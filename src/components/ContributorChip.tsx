"use client";

import { useEffect, useState } from "react";
import { User } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface Contributor {
  display_name: string | null;
  action: "added" | "updated";
  other_count: number;
}

const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((w) => Array.from(w)[0] ?? "")
    .join("")
    .toUpperCase();

/**
 * Quiet "Menu added by …" line. Renders nothing when nobody is on record,
 * or when the contributor SQL hasn't been run yet.
 */
export default function ContributorChip({
  restaurantId,
  refreshKey,
}: {
  restaurantId: string;
  /** Changes after an edit, so the line is read again. */
  refreshKey?: unknown;
}) {
  const [found, setFound] = useState<{ id: string; who: Contributor | null } | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase.rpc("restaurant_contributor", { p_restaurant_id: restaurantId }).then(({ data, error }) => {
      if (cancelled) return;
      setFound({ id: restaurantId, who: error ? null : ((data as Contributor[] | null)?.[0] ?? null) });
    });
    return () => {
      cancelled = true;
    };
  }, [restaurantId, refreshKey]);

  const who = found?.id === restaurantId ? found.who : null;
  if (!who) return null;

  const label = who.action === "added" ? "Menu added by" : "Last updated by";
  const name = who.display_name ?? "a community member";
  const others = who.other_count;
  const spoken = others > 0 ? `, and ${others} other ${others === 1 ? "contributor" : "contributors"}` : "";
  // Names usually end in an initial's period ("Ryan J."), so don't add a second one.
  const sentence = `${label} ${name}${spoken}`;

  return (
    <p className="mt-2 text-sm text-navy/70">
      <span className="sr-only">{sentence.endsWith(".") ? sentence : `${sentence}.`}</span>
      <span aria-hidden className="flex flex-wrap items-center gap-1.5">
        {label}
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-[0.65rem] font-extrabold text-gold">
          {who.display_name ? initials(who.display_name) : <User className="h-3.5 w-3.5" />}
        </span>
        <span className="font-semibold text-navy">{name}</span>
        {others > 0 && <span className="rounded-full bg-navy/5 px-2 text-xs font-bold text-navy">+{others}</span>}
      </span>
    </p>
  );
}
