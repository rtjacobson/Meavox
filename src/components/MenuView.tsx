"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Megaphone, Check, MapPin, ChevronDown, Lock, Heart } from "lucide-react";
import MenuCard from "./MenuCard";
import ItemDetail from "./ItemDetail";
import ShowServer from "./ShowServer";
import GeneratePhotos from "./GeneratePhotos";
import AccessibilityCard from "./AccessibilityCard";
import TestBadge from "./TestBadge";
import ContributorChip from "./ContributorChip";
import FavoriteButton from "./FavoriteButton";
import { useFavorites } from "@/lib/favorites";
import { useAuth } from "@/lib/auth";
import type { Ownership } from "@/lib/menuDb";
import type { MenuItem, OrderLine } from "@/lib/types";
import { sortCategories } from "@/lib/menuCategoryOrder";
import { orderPhrase } from "@/lib/orderPhrase";

const DEBOUNCE_MS = 400;
const TOAST_MS = 1800;

export default function MenuView({
  restaurant,
  restaurantId,
  menuSource,
  items,
  onItemImage,
  onItemUpdate,
  onItemDelete,
  ownership,
}: {
  restaurant: { name: string; address: string; mapsUrl?: string | null; isTest?: boolean };
  /** Set for saved restaurants: shows the shared sensory & accessibility card. */
  restaurantId?: string;
  /** Set on a linked location: the root restaurant whose menu & photos it shares. */
  menuSource?: { id: string; name: string } | null;
  items: MenuItem[];
  onItemImage?: (id: string, url: string) => void;
  /** Set for saved menus: lets the detail view edit an item and replace its photo. */
  onItemUpdate?: (updated: MenuItem) => void;
  /** Set for saved menus: lets the detail view remove an item. */
  onItemDelete?: (id: string) => void;
  /** Owner / lock state of this menu; locked menus hide public edit controls. */
  ownership?: Ownership;
}) {
  const { isAdmin, user } = useAuth();
  const isOwner = !!user && !!ownership?.ownerId && ownership.ownerId === user.id;
  const isManager = isAdmin || isOwner;
  const canEdit = !ownership?.isLocked || isManager;
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [showServer, setShowServer] = useState(false);
  const [detail, setDetail] = useState<MenuItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const locked = useRef<Set<string>>(new Set());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const pillBar = useRef<HTMLDivElement>(null);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const defaultSize = (item: MenuItem) => (item.sizes ? item.sizes.length - 1 : 0);

  function showToast(msg: string) {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }

  function add(item: MenuItem, qty = 1, sizeIndex = defaultSize(item)) {
    setLines((prev) => {
      // Merge into an untouched line of the same item and size; otherwise start a new line.
      const i = prev.findIndex(
        (l) => l.item.id === item.id && l.modifiers.length === 0 && !l.note?.trim() && l.sizeIndex === sizeIndex,
      );
      if (i >= 0) return prev.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l));
      return [...prev, { key: `${item.id}-${Date.now()}`, item, qty, sizeIndex, modifiers: [] }];
    });
    showToast(`Added ${orderPhrase(qty, item.name)}`);
  }

  // The "+" button: adds exactly 1, ignoring rapid repeat taps on the same item.
  function quickAdd(item: MenuItem) {
    if (locked.current.has(item.id)) return;
    locked.current.add(item.id);
    setTimeout(() => locked.current.delete(item.id), DEBOUNCE_MS);
    add(item);
  }

  const countFor = (id: string) =>
    lines.filter((l) => l.item.id === id).reduce((n, l) => n + l.qty, 0);
  const totalCount = lines.reduce((n, l) => n + l.qty, 0);

  // "Saved dishes" filter (saved restaurants only; the demo menu has nothing to save).
  const { isSaved, promptSignIn } = useFavorites();
  const [savedFilter, setSavedFilter] = useState(false);
  const savedOnly = savedFilter && !!user;
  const savedCount = items.filter((i) => isSaved("item", i.id)).length;
  const shownItems = savedOnly ? items.filter((i) => isSaved("item", i.id)) : items;

  const allCategories = useMemo(() => sortCategories(items.map((i) => i.category)), [items]);
  const categoryKey = JSON.stringify(sortCategories(shownItems.map((i) => i.category)));
  const categories = useMemo(() => JSON.parse(categoryKey) as string[], [categoryKey]);
  const catId = (cat: string) => `cat-${categories.indexOf(cat)}`;
  const showPills = categories.length > 1;

  // Highlight the pill for the section currently under the sticky bars.
  useEffect(() => {
    if (!showPills) return;
    function update() {
      let current = categories[0];
      for (const cat of categories) {
        const el = document.getElementById(`cat-${categories.indexOf(cat)}`);
        if (el && el.getBoundingClientRect().top <= 150) current = cat;
      }
      setActiveCat(current);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [categories, showPills]);

  // Keep the active pill visible inside the horizontal bar.
  useEffect(() => {
    const bar = pillBar.current;
    if (!bar || !activeCat) return;
    const pill = bar.querySelector<HTMLElement>(`[data-cat="${CSS.escape(catId(activeCat))}"]`);
    if (pill) bar.scrollTo({ left: pill.offsetLeft - bar.clientWidth / 2 + pill.clientWidth / 2, behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCat]);

  // Arriving from the Saved list (#item-<id>): scroll to that dish and focus it.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith("item-")) return;
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById(id);
      card?.scrollIntoView({ block: "center" });
      card?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function toggle(cat: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  }

  function jumpTo(cat: string) {
    setCollapsed((prev) => {
      if (!prev.has(cat)) return prev;
      const next = new Set(prev);
      next.delete(cat);
      return next;
    });
    setActiveCat(cat);
    // Wait a frame so an expanded section has laid out before scrolling.
    requestAnimationFrame(() =>
      document.getElementById(catId(cat))?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-extrabold text-navy">
            {restaurant.name}
            {isAdmin && restaurant.isTest && <TestBadge />}
          </h1>
          {restaurantId && <FavoriteButton kind="restaurant" id={restaurantId} name={restaurant.name} />}
        </div>
        <p className="text-sm text-navy/70">{restaurant.address}</p>
        {restaurant.mapsUrl && /^https:\/\//.test(restaurant.mapsUrl) && (
          <a
            href={restaurant.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-navy underline"
          >
            <MapPin className="h-4 w-4" aria-hidden />
            Open in Google Maps
          </a>
        )}
        {menuSource && (
          <p className="text-sm text-navy/70">
            Sharing menu &amp; photos with{" "}
            <Link href={`/r/${menuSource.id}`} className="font-semibold underline">
              {menuSource.name}
            </Link>
          </p>
        )}
        {ownership?.isLocked && !isManager && (
          <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-navy/70">
            <Lock className="h-4 w-4" aria-hidden />
            {ownership.isClaimed ? "Owner verified / Locked" : "Locked"}: to fix something, use Report issue
          </p>
        )}
        {restaurantId && <ContributorChip restaurantId={restaurantId} refreshKey={items} />}
        <p className="mt-2 text-sm text-navy/70">
          Tap a photo for details. Tap <span className="font-bold">+</span> to add one to your order.
        </p>
      </div>

      {restaurantId && <AccessibilityCard restaurantId={restaurantId} />}

      {onItemImage && canEdit && <GeneratePhotos items={items} onImage={onItemImage} />}

      {restaurantId && (
        <button
          type="button"
          aria-pressed={savedOnly}
          onClick={() => (user ? setSavedFilter((v) => !v) : promptSignIn())}
          className={`flex min-h-11 items-center gap-2 self-start rounded-full border-2 px-4 text-sm font-bold ${
            savedOnly ? "border-navy bg-navy text-gold" : "border-navy/20 bg-white text-navy"
          }`}
        >
          <Heart className="h-4 w-4" fill={savedOnly ? "currentColor" : "none"} aria-hidden />
          Saved dishes{user ? ` (${savedCount})` : ""}
        </button>
      )}

      {savedOnly && shownItems.length === 0 && (
        <p role="status" className="rounded-xl bg-navy/5 p-4 text-center text-navy">
          No saved dishes here yet. Turn off this filter and tap the heart on a dish.
        </p>
      )}

      {showPills && (
        <nav
          aria-label="Menu categories"
          className="sticky top-16 z-20 -mx-1 rounded-xl bg-white/95 shadow-sm backdrop-blur"
        >
          <div
            ref={pillBar}
            className="flex gap-2 overflow-x-auto px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {categories.map((cat) => {
              const active = cat === activeCat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-cat={catId(cat)}
                  onClick={() => jumpTo(cat)}
                  aria-label={`Jump to ${cat}`}
                  aria-current={active ? "true" : undefined}
                  className={`min-h-11 shrink-0 whitespace-nowrap rounded-full border-2 px-4 text-sm font-bold ${
                    active
                      ? "border-gold bg-gold text-navy"
                      : "border-navy/20 bg-white text-navy"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {categories.map((cat) => {
        const open = !collapsed.has(cat);
        const catItems = shownItems.filter((i) => i.category === cat);
        return (
          <section key={cat} id={catId(cat)} className="flex scroll-mt-36 flex-col gap-3">
            <h2>
              <button
                type="button"
                onClick={() => toggle(cat)}
                aria-expanded={open}
                aria-controls={`${catId(cat)}-items`}
                className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-lg font-bold uppercase tracking-wide text-navy/70"
              >
                <span>
                  {cat} <span className="text-sm font-semibold text-navy/70">({catItems.length})</span>
                </span>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`}
                  aria-hidden
                />
              </button>
            </h2>
            {open && (
              <div id={`${catId(cat)}-items`} className="grid grid-cols-1 gap-4">
                {catItems.map((item) => (
                  <div key={item.id} id={`item-${item.id}`} className="scroll-mt-36">
                    <MenuCard
                      item={item}
                      restaurantId={restaurantId}
                      count={countFor(item.id)}
                      onOpen={() => setDetail(item)}
                      onAdd={() => quickAdd(item)}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}

      {/* Added-to-order confirmation */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex justify-center px-4"
      >
        {toast && (
          <div className="flex items-center gap-2 rounded-full bg-gold px-5 py-3 text-lg font-extrabold text-navy shadow-xl">
            <Check className="h-5 w-5" aria-hidden />
            {toast}
          </div>
        )}
      </div>

      {/* Pinned Show Server button */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-navy/10 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md md:max-w-2xl">
          <button
            type="button"
            onClick={() => setShowServer(true)}
            className="flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-navy text-xl font-extrabold text-gold shadow-lg active:scale-[0.99]"
          >
            <Megaphone className="h-6 w-6" aria-hidden />
            Show Server
            {totalCount > 0 && (
              <span className="rounded-full bg-gold px-3 py-0.5 text-base text-navy">{totalCount}</span>
            )}
          </button>
        </div>
      </div>

      {detail && (
        <ItemDetail
          item={detail}
          categories={allCategories}
          restaurantId={onItemUpdate ? restaurantId : undefined}
          canEdit={canEdit}
          isManager={isManager}
          isOwner={isOwner}
          menuClaimed={ownership?.isClaimed}
          onDeleted={
            onItemDelete
              ? (id) => {
                  setDetail(null);
                  // Deleted dishes must not reach Show Server either.
                  setLines((prev) => prev.filter((l) => l.item.id !== id));
                  onItemDelete(id);
                  showToast(`Removed ${detail.name}`);
                }
              : undefined
          }
          onSaved={
            onItemUpdate
              ? (u) => {
                  setDetail(u);
                  onItemUpdate(u);
                }
              : undefined
          }
          onClose={() => setDetail(null)}
          onAdd={(qty, sizeIndex) => {
            add(detail, qty, sizeIndex);
            setDetail(null);
          }}
        />
      )}

      {showServer && (
        <ShowServer lines={lines} setLines={setLines} onClose={() => setShowServer(false)} />
      )}
    </div>
  );
}
