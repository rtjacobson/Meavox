/**
 * Prices are `number | null` everywhere: 0 means free, null means the menu doesn't list one.
 * Always compare against null; a truthiness check would treat free items as unpriced.
 */

export const formatPrice = (n: number | null) =>
  n === null ? "Price not listed" : n === 0 ? "Free" : `$${n.toFixed(2)}`;

/**
 * Reads a price input. Blank is null (not listed); "0", "0.00" and "free" are 0.
 * Also accepts "12", "12.5", "$12.50" and ".5". Returns undefined if it can't be read.
 */
export function parsePrice(raw: string): number | null | undefined {
  const s = raw.trim().replace(/^\$/, "").trim();
  if (!s) return null;
  if (/^(free|complimentary)$/i.test(s)) return 0;
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return undefined;
  return Number(s);
}

export const priceToInput = (n: number | null) => (n === null ? "" : String(n));
