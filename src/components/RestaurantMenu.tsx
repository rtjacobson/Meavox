"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import MenuView from "./MenuView";
import AccessibilityCard from "./AccessibilityCard";
import SqlHelp from "./SqlHelp";
import AdminBar from "./AdminBar";
import ReportButton from "./ReportButton";
import ClaimButton from "./ClaimButton";
import FavoriteButton from "./FavoriteButton";
import OwnerControls from "./OwnerControls";
import { loadRestaurantMenu, type Ownership } from "@/lib/menuDb";
import { useAuth } from "@/lib/auth";
import type { MenuItem } from "@/lib/types";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "missing" }
  | {
      kind: "ready";
      restaurant: { name: string; address: string; mapsUrl: string | null; isTest: boolean };
      ownership: Ownership;
      items: MenuItem[];
      menuSource: { id: string; name: string } | null;
      linkedCount: number;
    };

export default function RestaurantMenu({ id }: { id: string }) {
  const { isAdmin, profileReady, user } = useAuth();
  const [loaded, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    loadRestaurantMenu(id)
      .then((r) => {
        if (cancelled) return;
        setState(r ? { kind: "ready", ...r } : { kind: "missing" });
      })
      .catch((e: Error) => !cancelled && setState({ kind: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const setTest = (isTest: boolean) =>
    setState((prev) => (prev.kind === "ready" ? { ...prev, restaurant: { ...prev.restaurant, isTest } } : prev));
  const setLocked = (isLocked: boolean) =>
    setState((prev) => (prev.kind === "ready" ? { ...prev, ownership: { ...prev.ownership, isLocked } } : prev));
  let state: State = loaded;
  // Test restaurants look exactly like a missing one to non-admins.
  if (state.kind === "ready" && state.restaurant.isTest && profileReady && !isAdmin) state = { kind: "missing" };
  if (state.kind === "loading" || (state.kind === "ready" && state.restaurant.isTest && !profileReady)) {
    return (
      <div className="flex items-center justify-center gap-3 py-20 text-lg font-semibold text-navy/70">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        Loading menu…
      </div>
    );
  }
  if (state.kind === "error") return <SqlHelp message={state.message} />;
  if (state.kind === "missing") {
    return (
      <div className="py-16 text-center">
        <p className="text-xl font-bold text-navy">We couldn&apos;t find that restaurant.</p>
        <Link href="/" className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-navy px-5 font-bold text-gold">
          Back home
        </Link>
      </div>
    );
  }
  const own = state.ownership;
  const isOwner = !!user && !!own.ownerId && own.ownerId === user.id;
  const ownerBar = (isOwner || isAdmin) && (
    <OwnerControls ownership={own} isOwner={isOwner} onLockChange={setLocked} />
  );
  const claim = !own.isClaimed && <ClaimButton restaurantId={own.restaurantId} />;
  if (state.items.length === 0) {
    return (
      <div className="py-16 text-center">
        <div className="flex items-center justify-center gap-3">
          <h1 className="text-2xl font-extrabold text-navy">{state.restaurant.name}</h1>
          <FavoriteButton kind="restaurant" id={id} name={state.restaurant.name} />
        </div>
        {state.menuSource && (
          <p className="mt-1 text-sm text-navy/70">
            Sharing menu &amp; photos with{" "}
            <Link href={`/r/${state.menuSource.id}`} className="font-semibold underline">
              {state.menuSource.name}
            </Link>
          </p>
        )}
        <p className="mt-2 text-navy/70">No menu items yet.</p>
        <div className="mt-5 text-left">
          <AccessibilityCard restaurantId={id} />
        </div>
        <Link href="/scan" className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-navy px-5 font-bold text-gold">
          Scan this menu
        </Link>
        {ownerBar && <div className="mt-4 text-left">{ownerBar}</div>}
        <div className="mt-2 flex flex-col items-center">
          <ReportButton restaurantId={id} />
          {claim}
        </div>
        <div className="text-left">
          <AdminBar
            restaurantId={id}
            name={state.restaurant.name}
            rootId={state.menuSource?.id ?? id}
            rootName={state.menuSource?.name ?? state.restaurant.name}
            linkedCount={state.linkedCount}
            isTest={state.restaurant.isTest}
            onTestChange={setTest}
          />
        </div>
      </div>
    );
  }
  const setUpdated = (u: MenuItem) =>
    setState((prev) =>
      prev.kind === "ready" ? { ...prev, items: prev.items.map((i) => (i.id === u.id ? u : i)) } : prev,
    );
  const setDeleted = (itemId: string) =>
    setState((prev) => (prev.kind === "ready" ? { ...prev, items: prev.items.filter((i) => i.id !== itemId) } : prev));
  const setImage = (itemId: string, url: string) =>
    setState((prev) =>
      prev.kind === "ready"
        ? {
            ...prev,
            items: prev.items.map((i) => (i.id === itemId ? { ...i, image_url: url, image_source: "ai" } : i)),
          }
        : prev,
    );
  return (
    <>
      {ownerBar && <div className="mb-5">{ownerBar}</div>}
      <MenuView restaurant={state.restaurant} restaurantId={id} menuSource={state.menuSource} items={state.items} onItemImage={setImage} onItemUpdate={setUpdated} onItemDelete={setDeleted} ownership={own} />
      <div className="px-4 pb-8">
        <ReportButton restaurantId={id} />
        {claim && <div>{claim}</div>}
        <AdminBar
          restaurantId={id}
          name={state.restaurant.name}
          rootId={state.menuSource?.id ?? id}
          rootName={state.menuSource?.name ?? state.restaurant.name}
          linkedCount={state.linkedCount}
          isTest={state.restaurant.isTest}
          onTestChange={setTest}
        />
      </div>
    </>
  );
}
