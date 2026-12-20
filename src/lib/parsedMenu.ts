import type { DietaryTag } from "./types";

/** One menu line as returned by /api/parse-menu. */
export interface ParsedItem {
  name: string;
  description: string;
  /** Dollars. 0 is valid (free items). */
  price: number;
  category: string;
  tags: DietaryTag[];
}

export interface ParseMenuResponse {
  /** True while the parser is a canned demo response (no AI key wired up yet). */
  stub: boolean;
  /** Where the menu came from: uploaded photos/PDF or an imported web page. */
  source: "photos" | "url";
  pages: number;
  restaurant: { name: string; address: string };
  items: ParsedItem[];
}

export const MAX_PAGES = 10;
