import { Camera, Sparkles, Plus } from "lucide-react";
import type { MenuItem } from "@/lib/types";
import { formatPrice } from "@/lib/sampleMenu";

export function FoodImage({ item, className = "" }: { item: MenuItem; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.image_url}
      alt={item.name}
      loading="lazy"
      className={`bg-navy/10 object-cover ${className}`}
    />
  );
}

export function SourceBadge({ source }: { source: MenuItem["image_source"] }) {
  const owner = source === "owner";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold backdrop-blur ${
        owner ? "bg-navy/80 text-gold" : "bg-black/45 text-white/90"
      }`}
    >
      {owner ? <Camera className="h-3 w-3" aria-hidden /> : <Sparkles className="h-3 w-3" aria-hidden />}
      {owner ? "Owner Photo" : "AI Preview"}
    </span>
  );
}

/** Large edge-to-edge photo card: photo, name, price, source badge. Nothing else. */
export default function MenuCard({
  item,
  count,
  onAdd,
}: {
  item: MenuItem;
  count: number;
  onAdd: () => void;
}) {
  const fromPrice = item.sizes ? Math.min(...item.sizes.map((s) => s.price)) : item.price;
  return (
    <button
      type="button"
      onClick={onAdd}
      aria-label={`Add ${item.name}, ${formatPrice(fromPrice)}`}
      className={`relative block w-full overflow-hidden rounded-3xl bg-navy text-left shadow-lg ring-4 transition active:scale-[0.985] ${
        count > 0 ? "ring-gold" : "ring-transparent"
      }`}
    >
      <FoodImage item={item} className="aspect-[4/3] w-full" />

      <div className="absolute left-3 top-3">
        <SourceBadge source={item.image_source} />
      </div>

      {count > 0 ? (
        <span className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-gold text-xl font-extrabold text-navy shadow-lg">
          {count}
        </span>
      ) : (
        <span className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-navy shadow-lg">
          <Plus className="h-6 w-6" aria-hidden />
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-4 pb-3 pt-12">
        <p className="text-2xl font-extrabold leading-tight text-white">{item.name}</p>
        <p className="shrink-0 rounded-xl bg-gold px-3 py-1 text-xl font-extrabold text-navy">
          {formatPrice(fromPrice)}
        </p>
      </div>
    </button>
  );
}
