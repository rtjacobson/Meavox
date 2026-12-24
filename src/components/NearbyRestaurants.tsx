"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, MapPin, AlertCircle } from "lucide-react";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import TestBadge from "./TestBadge";
import FavoriteButton from "./FavoriteButton";
import { formatMiles, getBrowserPosition, haversineMiles, type Coords } from "@/lib/geo";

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
  | { kind: "done"; rows: RestaurantRow[]; miles: (number | null)[]; hasLocation: boolean };

type Limit = 5 | 15 | 25 | "all";
const LIMITS: { value: Limit; label: string }[] = [
  { value: 5, label: "5 mi" },
  { value: 15, label: "15 mi" },
  { value: 25, label: "25 mi" },
  { value: "all", label: "All" },
];
const LIMIT_KEY = "meavox.nearbyLimit";
const DEFAULT_LIMIT: Limit = 15;

function readLimit(): Limit {
  if (typeof window === "undefined") return DEFAULT_LIMIT;
  try {
    const v = window.localStorage.getItem(LIMIT_KEY);
    if (v === "all") return "all";
    const n = Number(v);
    if (n === 5 || n === 15 || n === 25) return n;
  } catch {
    // localStorage unavailable (private mode etc.)
  }
  return DEFAULT_LIMIT;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Closest first; restaurants without coordinates keep their order at the bottom. */
function sortByDistance(rows: RestaurantRow[], here: Coords | null) {
  const withMiles = rows.map((row) => {
    const lat = num(row.latitude);
    const lng = num(row.longitude);
    const miles = here && lat !== null && lng !== null ? haversineMiles(here, { lat, lng }) : null;
    return { row, miles };
  });
  if (here) withMiles.sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity));
  return { rows: withMiles.map((x) => x.row), miles: withMiles.map((x) => x.miles) };
}

export default function NearbyRestaurants() {
  const { isAdmin } = useAuth();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [limit, setLimit] = useState<Limit>(readLimit);

  function chooseLimit(next: Limit) {
    setLimit(next);
    try {
      window.localStorage.setItem(LIMIT_KEY, String(next));
    } catch {
      // ignore
    }
  }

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
    // With a location, look at more rows so the closest ones aren't cut off by the limit.
    const [here, result] = await Promise.all([
      getBrowserPosition(),
      // Test restaurants are admin-only.
      isAdmin ? supabase.from("restaurants").select("*").limit(500) : supabase.from("restaurants").select("*").eq("is_test", false).limit(500),
    ]);
    if (result.error) setState({ kind: "error", message: result.error.message });
    else {
      const sorted = sortByDistance((result.data ?? []) as RestaurantRow[], here);
      setState({
        kind: "done",
        rows: here ? sorted.rows : sorted.rows.slice(0, 25),
        miles: here ? sorted.miles : sorted.miles.slice(0, 25),
        hasLocation: !!here,
      });
    }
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
        <p className="text-center text-sm text-navy/70">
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

      {state.kind === "done" && state.rows.length > 0 && (() => {
        const filtering = state.hasLocation && limit !== "all";
        const visible = state.rows
          .map((row, i) => ({ row, miles: state.miles[i] }))
          .filter((x) => !filtering || (x.miles != null && x.miles <= (limit as number)));
        return (
          <>
            <h2 className="sr-only">Nearby restaurants</h2>
            <div role="group" aria-label="Distance limit" className="flex gap-2">
              {LIMITS.map((l) => {
                const active = l.value === limit;
                return (
                  <button
                    key={l.label}
                    type="button"
                    onClick={() => chooseLimit(l.value)}
                    aria-pressed={active}
                    className={`min-h-11 flex-1 rounded-full border-2 px-3 text-base font-bold active:scale-[0.98] ${
                      active
                        ? "border-navy bg-navy text-gold"
                        : "border-navy/30 bg-white text-navy"
                    }`}
                  >
                    {l.label}
                  </button>
                );
              })}
            </div>

            {visible.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-xl bg-navy/5 p-4 text-center text-navy">
                <p>
                  No restaurants within {limit} miles yet. Add one by scanning a menu below, or
                  widen your search.
                </p>
                <button
                  type="button"
                  onClick={() => chooseLimit("all")}
                  className="min-h-11 rounded-full bg-navy px-5 font-bold text-gold active:scale-[0.98]"
                >
                  Show All
                </button>
              </div>
            ) : (
              <ul className="flex flex-col divide-y divide-navy/10 overflow-hidden rounded-2xl border border-navy/15">
                {visible.map(({ row, miles }, i) => {
                  const name = pick(row, ["name", "title"]) ?? "Unnamed restaurant";
                  const address = pick(row, ["address", "formatted_address", "city"]);
                  return (
                    <li key={String(row.id ?? row.google_place_id ?? i)} className="flex items-center">
                      <Link
                        href={row.id != null ? `/r/${row.id}` : "/menu"}
                        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 active:bg-navy/5"
                      >
                        <div className="flex-1">
                          <h3 className="flex items-center gap-2 text-lg font-bold text-navy">
                            {name}
                            {isAdmin && row.is_test === true && <TestBadge />}
                          </h3>
                          {address && <p className="text-sm text-navy/70">{address}</p>}
                        </div>
                        {miles != null && (
                          <span className="text-base font-bold text-navy/70">{formatMiles(miles)}</span>
                        )}
                        <ChevronRight className="h-5 w-5 text-navy/40" aria-hidden />
                      </Link>
                      {row.id != null && (
                        <FavoriteButton kind="restaurant" id={String(row.id)} name={name} className="mr-3" />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        );
      })()}
    </section>
  );
}
