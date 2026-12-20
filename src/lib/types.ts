export type DietaryTag = "GF" | "DF" | "NF" | "V" | "VG" | "Spicy";

export type ImageSource = "ai" | "owner" | "community";

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  /** Base price in dollars. */
  price: number;
  /** Optional size options; price is the size's full price. */
  sizes?: { label: string; price: number }[];
  tags: DietaryTag[];
  image_source: ImageSource;
  /** Null until a photo exists (generate-once AI image or owner upload). */
  image_url: string | null;
  category: string;
  isDrink?: boolean;
}

export interface OrderLine {
  key: string;
  item: MenuItem;
  qty: number;
  sizeIndex: number;
  modifiers: string[];
}

export const QUICK_MODIFIERS = [
  "Plain",
  "No sauce",
  "Sauce on the side",
  "Cut in half",
  "No ice",
] as const;

