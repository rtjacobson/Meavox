"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Megaphone, Check, MapPin } from "lucide-react";
import MenuCard from "./MenuCard";
import ItemDetail from "./ItemDetail";
import ShowServer from "./ShowServer";
import GeneratePhotos from "./GeneratePhotos";
import AccessibilityCard from "./AccessibilityCard";
import type { MenuItem, OrderLine } from "@/lib/types";

const DEBOUNCE_MS = 400;
const TOAST_MS = 1800;

export default function MenuView({
  restaurant,
  restaurantId,
  menuSource,
  items,
  onItemImage,
  onItemUpdate,
}: {
  restaurant: { name: string; address: string; mapsUrl?: string | null };
  /** Set for saved restaurants: shows the shared sensory & accessibility card. */
  restaurantId?: string;
  /** Set on a linked location: the root restaurant whose menu & photos it shares. */
  menuSource?: { id: string; name: string } | null;
  items: MenuItem[];
  onItemImage?: (id: string, url: string) => void;
  /** Set for saved menus: lets the detail view edit an item and replace its photo. */
  onItemUpdate?: (updated: MenuItem) => void;
}) {
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [showServer, setShowServer] = useState(false);
  const [detail, setDetail] = useState<MenuItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const locked = useRef<Set<string>>(new Set());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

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
        (l) => l.item.id === item.id && l.modifiers.length === 0 && l.sizeIndex === sizeIndex,
      );
      if (i >= 0) return prev.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l));
      return [...prev, { key: `${item.id}-${Date.now()}`, item, qty, sizeIndex, modifiers: [] }];
    });
    showToast(`Added ${qty} ${item.name}`);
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

  const categories = [...new Set(items.map((i) => i.category))];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-extrabold text-navy">{restaurant.name}</h1>
        <p className="text-sm text-navy/60">{restaurant.address}</p>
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
          <p className="text-sm text-navy/60">
            Sharing menu &amp; photos with{" "}
            <Link href={`/r/${menuSource.id}`} className="font-semibold underline">
              {menuSource.name}
            </Link>
          </p>
        )}
        <p className="mt-2 text-sm text-navy/70">
          Tap a photo for details. Tap <span className="font-bold">+</span> to add one to your order.
        </p>
      </div>

      {restaurantId && <AccessibilityCard restaurantId={restaurantId} />}

      {onItemImage && <GeneratePhotos items={items} onImage={onItemImage} />}

      {categories.map((cat) => (
        <section key={cat} className="flex flex-col gap-3">
          <h2 className="text-lg font-bold uppercase tracking-wide text-navy/70">{cat}</h2>
          <div className="grid grid-cols-1 gap-4">
            {items
              .filter((i) => i.category === cat)
              .map((item) => (
                <MenuCard
                  key={item.id}
                  item={item}
                  count={countFor(item.id)}
                  onOpen={() => setDetail(item)}
                  onAdd={() => quickAdd(item)}
                />
              ))}
          </div>
        </section>
      ))}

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
          categories={categories}
          restaurantId={onItemUpdate ? restaurantId : undefined}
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
