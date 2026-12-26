"use client";

import { useId } from "react";
import { parsePrice } from "@/lib/price";

/** Price input with a "Free / Complimentary" shortcut, shared by the review screen and the item editor. */
export default function PriceField({
  value,
  onChange,
  invalid = false,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Show the "can't read this price" message. */
  invalid?: boolean;
}) {
  const id = useId();
  const free = parsePrice(value) === 0;
  return (
    <div className="flex flex-col gap-1 text-sm font-bold text-navy">
      <label htmlFor={id}>Price</label>
      <span className="relative">
        <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-navy/70">
          $
        </span>
        <input
          id={id}
          inputMode="decimal"
          className="min-h-12 w-full rounded-xl border-2 border-navy/20 bg-white pl-7 pr-3 text-lg font-normal text-navy placeholder:text-navy/70 focus:border-navy"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Not listed"
          aria-invalid={invalid}
          aria-describedby={`${id}-help`}
        />
      </span>
      {invalid && <span className="text-red-700">Enter a number like 4.50, or leave it blank.</span>}
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="h-5 w-5 accent-navy"
          checked={free}
          onChange={(e) => onChange(e.target.checked ? "0" : "")}
        />
        Free / Complimentary
      </label>
      <span id={`${id}-help`} className="text-xs font-normal text-navy/70">
        Enter 0 for free items like chips &amp; salsa. Leave blank if no price is listed.
      </span>
    </div>
  );
}
