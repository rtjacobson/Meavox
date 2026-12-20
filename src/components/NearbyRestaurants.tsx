"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, MapPin, AlertCircle } from "lucide-react";
import { supabase, supabaseConfigured } from "@/lib/supabase";

// The restaurants table shape isn't final yet, so read fields defensively.
type RestaurantRow = Record<string, unknown> & { id?: string | number };

const pick = (row: RestaurantRow, keys: string[]) => {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return undefined;
};

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "done"; rows: RestaurantRow[] };

export default function NearbyRestaurants() {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function findNearby() {
    // Stub: real version will use geolocation + Google Places (deduped on google_place_id).
    if (!supabase) {
      setState({
        kind: "error",
        message:
          "Supabase isn't connected yet. Add your anon key to .env.local and restart the dev server.",
      });
      return;
    }
    setState({ kind: "loading" });
    const { data, error } = await supabase.from("restaurants").select("*").limit(25);
    if (error) setState({ kind: "error", message: error.message });
    else setState({ kind: "done", rows: (data ?? []) as RestaurantRow[] });
  }

  return (
    <section className="flex flex-col gap-3">
      <button
        type="button"
        onClick={findNearby}
        disabled={state.kind === "loading"}
        className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-gold px-5 text-xl font-extrabold text-navy shadow-md active:scale-[0.99] disabled:opacity-70"
      >
        {state.kind === "loading" ? (
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        ) : (
          <MapPin className="h-6 w-6" aria-hidden />
        )}
        Find Nearby Restaurant
      </button>

      {!supabaseConfigured && state.kind === "idle" && (
        <p className="text-center text-sm text-navy/60">
          Demo mode — connect Supabase to load real restaurants.
        </p>
      )}

      {state.kind === "error" && (
        <div
          role="alert"
          className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <span>{state.message}</span>
        </div>
      )}

      {state.kind === "done" && state.rows.length === 0 && (
        <p className="rounded-xl bg-navy/5 p-4 text-center text-navy">
          No restaurants yet. Be the first — scan a menu below!
        </p>
      )}

      {state.kind === "done" && state.rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-navy/10 overflow-hidden rounded-2xl border border-navy/15">
          {state.rows.map((row, i) => {
            const name = pick(row, ["name", "title"]) ?? "Unnamed restaurant";
            const address = pick(row, ["address", "formatted_address", "city"]);
            return (
              <li key={String(row.id ?? row.google_place_id ?? i)}>
                {/* Until per-restaurant menus exist, every row opens the sample menu. */}
                <Link
                  href="/menu"
                  className="flex min-h-16 items-center gap-3 px-4 py-3 active:bg-navy/5"
                >
                  <div className="flex-1">
                    <p className="text-lg font-bold text-navy">{name}</p>
                    {address && <p className="text-sm text-navy/60">{address}</p>}
                  </div>
                  <ChevronRight className="h-5 w-5 text-navy/40" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
