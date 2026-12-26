/** "2 Fries", but "2 orders of 3 Tacos" when the dish name starts with its own count. */
export const orderPhrase = (qty: number, name: string) =>
  /^\d+\s/.test(name) ? `${qty} order${qty === 1 ? "" : "s"} of ${name}` : `${qty} ${name}`;
