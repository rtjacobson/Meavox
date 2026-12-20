/**
 * Literal AI food image prompt — see PROJECT_BIBLE.md §4.
 * Images are generated ONCE per menu item, stored, and reused.
 */
export function literalFoodImagePrompt(itemName: string, menuDescription: string) {
  return `Plain, realistic restaurant photograph of ${itemName}: ${menuDescription}. Served on a simple white ceramic plate on a neutral wooden or matte table. Natural indoor overhead lighting, 45-degree dining perspective. Include only the exact ingredients described—no extra garnishes, no artistic plating, no steam effects, no dramatic shadows, no text, no watermarks, no hands or utensils obstructing the food.`;
}
