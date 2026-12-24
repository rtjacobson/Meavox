"use client";

import { Heart } from "lucide-react";
import { useFavorites, type FavoriteKind } from "@/lib/favorites";

/** Heart toggle for a restaurant or a dish. */
export default function FavoriteButton({
  kind,
  id,
  name,
  restaurantId,
  className = "",
}: {
  kind: FavoriteKind;
  id: string;
  name: string;
  /** For dishes: the restaurant page it is being saved from. */
  restaurantId?: string;
  className?: string;
}) {
  const { isSaved, toggle } = useFavorites();
  const saved = isSaved(kind, id);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from favorites` : `Save ${name} to favorites`}
      onClick={() => toggle(kind, id, restaurantId)}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 shadow-sm active:scale-90 ${
        saved ? "border-gold bg-navy text-gold" : "border-navy/30 bg-white text-navy"
      } ${className}`}
    >
      <Heart className="h-6 w-6" fill={saved ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}
