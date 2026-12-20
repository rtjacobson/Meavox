import type { DietaryTag } from "./types";

/** Every tag the app understands, in display order. "Spicy" predates the dietary presets and is kept so existing dishes don't change. */
export const DIETARY_TAGS: { tag: DietaryTag; label: string; style: string }[] = [
  { tag: "GF", label: "Gluten-free", style: "bg-amber-100 text-amber-900" },
  { tag: "DF", label: "Dairy-free", style: "bg-sky-100 text-sky-900" },
  { tag: "NF", label: "Nut-free", style: "bg-orange-100 text-orange-900" },
  { tag: "V", label: "Vegetarian", style: "bg-green-100 text-green-900" },
  { tag: "VG", label: "Vegan", style: "bg-emerald-100 text-emerald-900" },
  { tag: "Spicy", label: "Spicy", style: "bg-red-100 text-red-900" },
];

export const VALID_TAGS: DietaryTag[] = DIETARY_TAGS.map((t) => t.tag);

export const TAG_LABELS = Object.fromEntries(DIETARY_TAGS.map((t) => [t.tag, t.label])) as Record<DietaryTag, string>;
export const TAG_STYLES = Object.fromEntries(DIETARY_TAGS.map((t) => [t.tag, t.style])) as Record<DietaryTag, string>;
