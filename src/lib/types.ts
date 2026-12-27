export type DietaryTag = "GF" | "DF" | "NF" | "V" | "VG" | "Spicy";

export type ImageSource = "ai" | "owner" | "community";

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  /** Base price in dollars. 0 is free; null means the menu doesn't list a price. */
  price: number | null;
  /** Optional size options; price is the size's full price. */
  sizes?: { label: string; price: number }[];
  tags: DietaryTag[];
  image_source: ImageSource;
  /** Null until a photo exists (generate-once AI image or owner upload). */
  image_url: string | null;
  category: string;
  isDrink?: boolean;
  /** Locked items can be changed only by the verified owner or an admin. */
  isLocked?: boolean;
  /** Only the owner or an admin can replace the photo. */
  photoLocked?: boolean;
  /** Only the owner or an admin can change the price. */
  priceLocked?: boolean;
}

export interface OrderLine {
  key: string;
  item: MenuItem;
  qty: number;
  sizeIndex: number;
  modifiers: string[];
  /** Free-text request for the server, e.g. "extra salsa". */
  note?: string;
}

export const QUICK_MODIFIERS = [
  "Plain",
  "No sauce",
  "Sauce on the side",
  "Cut in half",
  "No ice",
] as const;

/** A row of the `restaurants` table (fields read by the UI). */
export interface Restaurant {
  id: string;
  name: string;
  address?: string | null;
  menu_source_id?: string | null;
  /** Admin-only test record: hidden from everyone but admins. */
  is_test?: boolean;
}
