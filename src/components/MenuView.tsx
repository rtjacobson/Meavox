"use client";

import { useState } from "react";
import { Megaphone } from "lucide-react";
import MenuCard from "./MenuCard";
import ShowServer from "./ShowServer";
import type { MenuItem, OrderLine } from "@/lib/types";

export default function MenuView({
  restaurant,
  items,
}: {
  restaurant: { name: string; address: string };
  items: MenuItem[];
}) {
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [showServer, setShowServer] = useState(false);

  const defaultSize = (item: MenuItem) => (item.sizes ? item.sizes.length - 1 : 0);

  function add(item: MenuItem) {
    setLines((prev) => {
      // Bump an untouched line for this item; otherwise start a new line.
      const i = prev.findIndex(
        (l) => l.item.id === item.id && l.modifiers.length === 0 && l.sizeIndex === defaultSize(item),
      );
      if (i >= 0) return prev.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
      return [
        ...prev,
        { key: `${item.id}-${Date.now()}`, item, qty: 1, sizeIndex: defaultSize(item), modifiers: [] },
      ];
    });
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
        <p className="mt-2 text-sm text-navy/70">Tap a photo to add it to your order.</p>
      </div>

      {categories.map((cat) => (
        <section key={cat} className="flex flex-col gap-3">
          <h2 className="text-lg font-bold uppercase tracking-wide text-navy/70">{cat}</h2>
          <div className="grid grid-cols-1 gap-4">
            {items
              .filter((i) => i.category === cat)
              .map((item) => (
                <MenuCard key={item.id} item={item} count={countFor(item.id)} onAdd={() => add(item)} />
              ))}
          </div>
        </section>
      ))}

      {/* Pinned Show Server button */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-navy/10 bg-white/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-md">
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

      {showServer && (
        <ShowServer lines={lines} setLines={setLines} onClose={() => setShowServer(false)} />
      )}
    </div>
  );
}
