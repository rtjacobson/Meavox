import { Camera, Sparkles, Plus, Utensils, Lock } from "lucide-react";
import type { MenuItem } from "@/lib/types";
import TagPills from "./TagPills";
import FavoriteButton from "./FavoriteButton";
import { formatPrice } from "@/lib/price";

export function FoodImage({ item, className = "" }: { item: MenuItem; className?: string }) {
  if (!item.image_url) {
    return (
      <div
        role="img"
        aria-label={`No photo of ${item.name} yet`}
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-navy-light to-navy text-gold ${className}`}
      >
        <Utensils className="h-12 w-12" aria-hidden />
        <span aria-hidden className="text-sm font-semibold text-white/70">Photo coming soon</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.image_url}
      alt={`${item.image_source === "ai" ? "AI preview image" : "Photo"} of ${item.name}${
        item.category ? ` (${item.category})` : ""
      }`}
      loading="lazy"
      className={`bg-navy/10 object-cover ${className}`}
    />
  );
}

export function SourceBadge({ source }: { source: MenuItem["image_source"] }) {
  const real = source === "owner" || source === "community";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold backdrop-blur ${
        real ? "bg-navy/80 text-gold" : "bg-black/60 text-white/90"
      }`}
    >
      {real ? <Camera className="h-3 w-3" aria-hidden /> : <Sparkles className="h-3 w-3" aria-hidden />}
      {source === "owner" ? "Owner Photo" : source === "community" ? "Real Photo" : "AI Preview"}
    </span>
  );
}

/**
 * Photo card. Tapping the card opens the detail view (never adds).
 * Only the separate "+" button adds one item to the order.
 */
export default function MenuCard({
  item,
  count,
  onOpen,
  onAdd,
  restaurantId,
}: {
  /** Saved restaurants only: enables the favorite heart. */
  restaurantId?: string;
  item: MenuItem;
  count: number;
  onOpen: () => void;
  onAdd: () => void;
}) {
  const fromPrice = item.sizes ? Math.min(...item.sizes.map((s) => s.price)) : item.price;
  return (
    <div
      className={`relative overflow-hidden rounded-3xl bg-navy shadow-lg ring-4 ${
        count > 0 ? "ring-gold" : "ring-transparent"
      }`}
    >
      {/* The name is a real heading; the transparent button after the photo makes the whole card open details. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-4 pb-3 pt-12">
        <div className="flex min-w-0 flex-col-reverse items-start gap-1.5">
          <h3 className="text-2xl font-extrabold leading-tight text-white">{item.name}</h3>
          <TagPills tags={item.tags} />
        </div>
        {fromPrice !== null && (
          <span className="shrink-0 rounded-xl bg-gold px-3 py-1 text-xl font-extrabold text-navy">
            {formatPrice(fromPrice)}
          </span>
        )}
      </div>
      <FoodImage item={item} className="aspect-[4/3] w-full" />
      <button
        type="button"
        onClick={onOpen}
        aria-label={`View details for ${item.name}, ${formatPrice(fromPrice)}`}
        className="absolute inset-0 rounded-3xl transition focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-gold active:bg-black/10"
      />

      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5">
        <SourceBadge source={item.image_source} />
        {(item.isLocked || item.photoLocked || item.priceLocked) && (
          <span role="img" aria-label="Locked by owner" title="Locked by owner" className="rounded-full bg-black/45 p-1.5 text-white/90 backdrop-blur">
            <Lock className="h-3 w-3" aria-hidden />
          </span>
        )}
      </div>

      {/* Separate add action, top-right */}
      <div className="absolute right-3 top-3 flex items-center gap-2">
        {count > 0 && (
          <span
            role="img"
            aria-label={`${count} in your order`}
            className="flex h-11 min-w-11 items-center justify-center rounded-full bg-gold px-3 text-xl font-extrabold text-navy shadow-lg"
          >
            {count}
          </span>
        )}
        {restaurantId && <FavoriteButton kind="item" id={item.id} name={item.name} restaurantId={restaurantId} />}
        <button
          type="button"
          aria-label={`Add 1 ${item.name} to order`}
          onClick={(e) => {
            e.stopPropagation();
            onAdd();
          }}
          className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white bg-navy text-white shadow-lg active:scale-90"
        >
          <Plus className="h-7 w-7" aria-hidden />
        </button>
      </div>
    </div>
  );
}
