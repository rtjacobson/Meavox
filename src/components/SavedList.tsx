"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2 } from "lucide-react";
import FavoriteButton from "./FavoriteButton";
import SignInPrompt from "./SignInPrompt";
import { useAuth } from "@/lib/auth";
import { useFavorites } from "@/lib/favorites";
import { formatPrice } from "@/lib/price";
import { supabase } from "@/lib/supabase";

interface Place {
  name: string;
  address: string | null;
  is_test: boolean | null;
}
interface SavedRestaurant {
  restaurant_id: string;
  restaurants: Place | null;
}
interface SavedDish {
  menu_item_id: string;
  restaurant_id: string;
  restaurants: Place | null;
  menu_items: { name: string; price: number | null; is_active: boolean } | null;
}
type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "done"; uid: string; restaurants: SavedRestaurant[]; dishes: SavedDish[] };

const listClass = "flex flex-col divide-y divide-navy/10 overflow-hidden rounded-2xl border border-navy/15";
const linkClass = "flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 active:bg-navy/5";

/** The signed-in user's saved restaurants and dishes, newest first. */
export default function SavedList() {
  const { user, loading, isAdmin } = useAuth();
  const { ready, isSaved } = useFavorites();
  const [state, setState] = useState<State>({ kind: "loading" });
  const uid = user?.id;

  useEffect(() => {
    if (!supabase || !uid) return;
    let cancelled = false;
    const db = supabase;
    (async () => {
      const [r, d] = await Promise.all([
        db
          .from("favorite_restaurants")
          .select("restaurant_id, restaurants(name, address, is_test)")
          .order("created_at", { ascending: false }),
        db
          .from("favorite_items")
          .select("menu_item_id, restaurant_id, restaurants(name, address, is_test), menu_items(name, price, is_active)")
          .order("created_at", { ascending: false }),
      ]);
      if (cancelled) return;
      if (r.error || d.error) return setState({ kind: "error" });
      setState({
        kind: "done",
        uid,
        restaurants: r.data as unknown as SavedRestaurant[],
        dishes: d.data as unknown as SavedDish[],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  if (!loading && !user) return <SignInPrompt message="Sign in to see your saved restaurants and dishes." />;
  if (state.kind === "error") {
    return (
      <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-950">
        Couldn&apos;t load your favorites. Please try again.
      </p>
    );
  }
  if (loading || !ready || state.kind === "loading" || state.uid !== uid) {
    return (
      <p role="status" className="flex items-center justify-center gap-3 py-8 font-semibold text-navy/70">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        Loading your favorites…
      </p>
    );
  }

  // Un-hearting removes a row right away; test records stay admin-only.
  const visible = (p: Place | null) => !!p && (isAdmin || !p.is_test);
  const restaurants = state.restaurants.filter((r) => visible(r.restaurants) && isSaved("restaurant", r.restaurant_id));
  const dishes = state.dishes.filter(
    (d) => visible(d.restaurants) && d.menu_items?.is_active && isSaved("item", d.menu_item_id),
  );

  if (restaurants.length === 0 && dishes.length === 0) {
    return (
      <p className="rounded-xl bg-navy/5 p-4 text-center text-navy">
        Nothing saved yet. Tap the heart on a restaurant or dish to keep it here.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {restaurants.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-extrabold text-navy">Saved restaurants</h2>
          <ul className={listClass}>
            {restaurants.map(({ restaurant_id, restaurants: place }) => (
              <li key={restaurant_id} className="flex items-center gap-2 pr-3">
                <Link href={`/r/${restaurant_id}`} className={linkClass}>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-navy">{place!.name}</h3>
                    {place!.address && <p className="text-sm text-navy/70">{place!.address}</p>}
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-navy/40" aria-hidden />
                </Link>
                <FavoriteButton kind="restaurant" id={restaurant_id} name={place!.name} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {dishes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-extrabold text-navy">Saved dishes</h2>
          <ul className={listClass}>
            {dishes.map(({ menu_item_id, restaurant_id, restaurants: place, menu_items: dish }) => (
              <li key={menu_item_id} className="flex items-center gap-2 pr-3">
                <Link href={`/r/${restaurant_id}#item-${menu_item_id}`} className={linkClass}>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold text-navy">{dish!.name}</h3>
                    <p className="text-sm text-navy/70">
                      {formatPrice(dish!.price === null ? null : Number(dish!.price))} · {place!.name}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-navy/40" aria-hidden />
                </Link>
                <FavoriteButton kind="item" id={menu_item_id} name={dish!.name} restaurantId={restaurant_id} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
