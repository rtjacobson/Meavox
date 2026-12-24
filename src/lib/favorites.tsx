"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Modal from "@/components/Modal";
import SignInPrompt from "@/components/SignInPrompt";
import { useAuth } from "./auth";
import { supabase } from "./supabase";

export type FavoriteKind = "restaurant" | "item";

interface FavoritesState {
  /** False until the signed-in user's favorites have loaded. */
  ready: boolean;
  isSaved: (kind: FavoriteKind, id: string) => boolean;
  /** Flips a favorite right away, then saves it. `restaurantId` is required for items. */
  toggle: (kind: FavoriteKind, id: string, restaurantId?: string) => void;
  /** Shows the sign-in dialog (for signed-out visitors). */
  promptSignIn: () => void;
}

const FavoritesContext = createContext<FavoritesState>({
  ready: false,
  isSaved: () => false,
  toggle: () => {},
  promptSignIn: () => {},
});

const keyOf = (kind: FavoriteKind, id: string) => `${kind}:${id}`;
const ERROR_MS = 4000;

/** Per signed-in user: what the server has, and the writes still on their way. */
interface Session {
  uid: string | null;
  server: Set<string>;
  wanted: Map<string, boolean>;
  queue: Map<string, Promise<void>>;
}
const newSession = (uid: string | null): Session => ({ uid, server: new Set(), wanted: new Map(), queue: new Map() });

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const uid = user?.id ?? null;
  const [view, setView] = useState<{ uid: string | null; saved: Set<string> }>({ uid: null, saved: new Set() });
  const [needSignIn, setNeedSignIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const session = useRef<Session>(newSession(null));
  const errorTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(errorTimer.current), []);

  /** Screen state = what the server has, overridden by taps that are still saving. */
  const publish = useCallback((s: Session) => {
    if (session.current !== s) return; // signed out or switched accounts meanwhile
    const saved = new Set(s.server);
    for (const [key, on] of s.wanted) {
      if (on) saved.add(key);
      else saved.delete(key);
    }
    setView({ uid: s.uid, saved });
  }, []);

  useEffect(() => {
    const s = newSession(uid);
    session.current = s;
    if (!supabase || !uid) return;
    const db = supabase;
    (async () => {
      const [restaurants, items] = await Promise.all([
        db.from("favorite_restaurants").select("restaurant_id"),
        db.from("favorite_items").select("menu_item_id"),
      ]);
      // A failed load (e.g. supabase/favorites.sql not run yet) just leaves the hearts empty.
      for (const r of restaurants.data ?? []) s.server.add(keyOf("restaurant", String(r.restaurant_id)));
      for (const i of items.data ?? []) s.server.add(keyOf("item", String(i.menu_item_id)));
      publish(s);
    })();
  }, [uid, publish]);

  const saved = view.uid === uid ? view.saved : null;
  const isSaved = useCallback((kind: FavoriteKind, id: string) => saved?.has(keyOf(kind, id)) ?? false, [saved]);
  const ready = saved !== null;
  const promptSignIn = useCallback(() => setNeedSignIn(true), []);

  async function write(kind: FavoriteKind, id: string, on: boolean, userId: string, restaurantId?: string) {
    const db = supabase!;
    const table = kind === "restaurant" ? "favorite_restaurants" : "favorite_items";
    const column = kind === "restaurant" ? "restaurant_id" : "menu_item_id";
    if (on) {
      const row = { user_id: userId, [column]: id, ...(kind === "item" ? { restaurant_id: restaurantId } : {}) };
      const { error: e } = await db.from(table).insert(row);
      if (e && e.code !== "23505") throw e; // 23505: already saved (e.g. from another tab)
    } else {
      const { error: e } = await db.from(table).delete().eq("user_id", userId).eq(column, id);
      if (e) throw e;
    }
  }

  function toggle(kind: FavoriteKind, id: string, restaurantId?: string) {
    if (loading) return;
    if (!uid) return promptSignIn();
    const s = session.current;
    if (!supabase || s.uid !== uid) return;
    const key = keyOf(kind, id);
    const on = !isSaved(kind, id);
    s.wanted.set(key, on);
    setError(null);
    publish(s);

    // Writes for one favorite run in order, so fast double taps end in the right state.
    const run = (s.queue.get(key) ?? Promise.resolve()).then(async () => {
      try {
        await write(kind, id, on, uid, restaurantId);
        if (on) s.server.add(key);
        else s.server.delete(key);
      } catch {
        if (session.current === s) {
          setError(on ? "Couldn't save that favorite. Please try again." : "Couldn't remove that favorite. Please try again.");
          clearTimeout(errorTimer.current);
          errorTimer.current = setTimeout(() => setError(null), ERROR_MS);
        }
      }
      // Once the last queued write finishes, show what the server really has (reverts a failure).
      if (s.queue.get(key) === run) {
        s.queue.delete(key);
        s.wanted.delete(key);
        publish(s);
      }
    });
    s.queue.set(key, run);
  }

  return (
    <FavoritesContext.Provider value={{ ready, isSaved, toggle, promptSignIn }}>
      {children}
      <div role="alert" className="pointer-events-none fixed inset-x-0 bottom-28 z-[80] flex justify-center px-4">
        {error && <p className="rounded-2xl bg-red-800 px-5 py-3 text-base font-bold text-white shadow-xl">{error}</p>}
      </div>
      {needSignIn && !user && (
        <Modal title="Save favorites" onClose={() => setNeedSignIn(false)}>
          <SignInDialogBody onNavigate={() => setNeedSignIn(false)} />
        </Modal>
      )}
    </FavoritesContext.Provider>
  );
}

/** Moves keyboard / screen-reader focus into the dialog, and back again when it closes. */
function SignInDialogBody({ onNavigate }: { onNavigate: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector("a")?.focus();
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    // The provider outlives page changes, so close the dialog when the sign-in link is followed.
    <div ref={ref} className="mt-3" onClick={(e) => (e.target as Element).closest("a") && onNavigate()}>
      <SignInPrompt message="Sign in to save your favorite restaurants and dishes." />
    </div>
  );
}

export const useFavorites = () => useContext(FavoritesContext);
