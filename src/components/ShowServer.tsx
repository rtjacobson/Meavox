"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { X, Volume2, Minus, Plus, Trash2, SlidersHorizontal, ChevronUp } from "lucide-react";
import { FoodImage } from "./MenuCard";
import { QUICK_MODIFIERS, type OrderLine } from "@/lib/types";
import { formatPrice } from "@/lib/price";
import { orderPhrase } from "@/lib/orderPhrase";

const unitPrice = (l: OrderLine) => (l.item.sizes ? l.item.sizes[l.sizeIndex].price : l.item.price);
const linePrice = (l: OrderLine) => {
  const unit = unitPrice(l);
  return unit === null ? null : unit * l.qty;
};

// "No ice" only makes sense for drinks; food gets the rest.
const modifiersFor = (l: OrderLine) =>
  QUICK_MODIFIERS.filter((m) => (l.item.isDrink ? m === "No ice" : m !== "No ice"));

function describe(l: OrderLine) {
  const size = l.item.sizes ? `${l.item.sizes[l.sizeIndex].label} ` : "";
  const extras = [...l.modifiers, l.note?.trim()].filter(Boolean);
  const mods = extras.length ? `, ${extras.join(", ")}` : "";
  return `${orderPhrase(l.qty, `${size}${l.item.name}`)}${mods}`;
}

export default function ShowServer({
  lines,
  setLines,
  onClose,
}: {
  lines: OrderLine[];
  setLines: Dispatch<SetStateAction<OrderLine[]>>;
  onClose: () => void;
}) {
  // Which line has its Modifiers / Size panel open. Collapsed by default.
  const [openKey, setOpenKey] = useState<string | null>(null);

  // Lock background scroll and allow Escape to close.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      window.speechSynthesis?.cancel();
    };
  }, [onClose]);

  const update = (key: string, fn: (l: OrderLine) => OrderLine | null) =>
    setLines((prev) => prev.flatMap((l) => (l.key === key ? (fn(l) ?? []) : [l])));

  // Unpriced lines are left out of the total (and called out below it); free lines add 0.
  const priced = lines.map(linePrice).filter((p) => p !== null);
  const total = priced.length ? priced.reduce((n, p) => n + p, 0) : null;
  const unpriced = lines.length - priced.length;

  function readAloud() {
    if (!("speechSynthesis" in window) || lines.length === 0) return;
    window.speechSynthesis.cancel();
    const text = `Hello. I would like: ${lines.map(describe).join(". ")}. Thank you.`;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Order to show your server"
      className="fixed inset-0 z-50 flex flex-col bg-navy text-white"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/15 px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-12 items-center gap-2 rounded-xl px-3 text-lg font-bold text-white/90 active:bg-white/10"
        >
          <X className="h-6 w-6" aria-hidden />
          Close
        </button>
        <button
          type="button"
          onClick={readAloud}
          disabled={lines.length === 0}
          className="flex min-h-12 items-center gap-2 rounded-xl bg-gold px-4 text-lg font-extrabold text-navy disabled:opacity-40"
        >
          <Volume2 className="h-6 w-6" aria-hidden />
          Read aloud
        </button>
      </div>

      <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto px-4 py-5">
        <h2 className="text-3xl font-extrabold text-gold">I would like:</h2>

        {lines.length === 0 ? (
          <p className="mt-8 text-center text-xl text-white/70">
            Nothing yet. Close this and tap food photos to add them.
          </p>
        ) : (
          <ul className="mt-5 flex flex-col gap-6">
            {lines.map((l) => {
              const open = openKey === l.key;
              const chosenSize = l.item.sizes?.[l.sizeIndex].label;
              return (
                <li key={l.key} className="overflow-hidden rounded-3xl bg-white text-navy">
                  <FoodImage item={l.item} className="aspect-[4/3] w-full" />

                  <div className="p-4">
                    <p className="text-3xl font-extrabold leading-tight">
                      {l.qty > 1 && <span className="text-navy/70">{l.qty} × </span>}
                      {l.item.name}
                    </p>
                    {(chosenSize || l.modifiers.length > 0 || l.note?.trim()) && (
                      <p className="mt-1 text-xl font-bold text-red-700">
                        {[chosenSize, ...l.modifiers, l.note?.trim()].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <p className="mt-1 text-xl font-semibold text-navy/70">{formatPrice(linePrice(l))}</p>

                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenKey(open ? null : l.key)}
                      className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-navy/20 text-lg font-bold text-navy active:bg-navy/5"
                    >
                      {open ? (
                        <ChevronUp className="h-5 w-5" aria-hidden />
                      ) : (
                        <SlidersHorizontal className="h-5 w-5" aria-hidden />
                      )}
                      {l.item.sizes ? "Modifiers / Size" : "Modifiers / Note"}
                    </button>

                    {open && (
                      <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-navy/5 p-3">
                        {l.item.sizes && (
                          <div className="flex gap-2" role="radiogroup" aria-label="Size">
                            {l.item.sizes.map((s, i) => (
                              <button
                                key={s.label}
                                type="button"
                                role="radio"
                                aria-checked={l.sizeIndex === i}
                                onClick={() => update(l.key, (x) => ({ ...x, sizeIndex: i }))}
                                className={`min-h-12 flex-1 rounded-xl border-2 text-lg font-bold ${
                                  l.sizeIndex === i
                                    ? "border-navy bg-navy text-gold"
                                    : "border-navy/20 bg-white text-navy"
                                }`}
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          {modifiersFor(l).map((m) => {
                            const on = l.modifiers.includes(m);
                            return (
                              <button
                                key={m}
                                type="button"
                                aria-pressed={on}
                                onClick={() =>
                                  update(l.key, (x) => ({
                                    ...x,
                                    modifiers: on ? x.modifiers.filter((y) => y !== m) : [...x.modifiers, m],
                                  }))
                                }
                                className={`min-h-11 rounded-full border-2 px-4 text-base font-semibold ${
                                  on ? "border-gold bg-gold text-navy" : "border-navy/20 bg-white text-navy"
                                }`}
                              >
                                {m}
                              </button>
                            );
                          })}
                        </div>
                        <label className="flex flex-col gap-1 text-base font-semibold">
                          Note for your server
                          <input
                            className="min-h-12 w-full rounded-xl border-2 border-navy/20 bg-white px-3 text-lg font-normal text-navy placeholder:text-navy/70 focus:border-navy"
                            value={l.note ?? ""}
                            maxLength={80}
                            onChange={(e) => update(l.key, (x) => ({ ...x, note: e.target.value }))}
                            placeholder="e.g. extra salsa"
                          />
                        </label>
                      </div>
                    )}

                    <div className="mt-4 flex items-center justify-between border-t border-navy/10 pt-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-label={`One less ${l.item.name}`}
                          onClick={() => update(l.key, (x) => (x.qty > 1 ? { ...x, qty: x.qty - 1 } : null))}
                          className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-navy/20"
                        >
                          <Minus className="h-5 w-5" aria-hidden />
                        </button>
                        <span className="w-6 text-center text-2xl font-extrabold">{l.qty}</span>
                        <button
                          type="button"
                          aria-label={`One more ${l.item.name}`}
                          onClick={() => update(l.key, (x) => ({ ...x, qty: x.qty + 1 }))}
                          className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-navy/20"
                        >
                          <Plus className="h-5 w-5" aria-hidden />
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${l.item.name}`}
                        onClick={() => update(l.key, () => null)}
                        className="flex min-h-12 items-center gap-1 rounded-xl px-3 font-semibold text-red-700"
                      >
                        <Trash2 className="h-5 w-5" aria-hidden />
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <div className="border-t border-white/15 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-md items-baseline justify-between">
            <span className="text-xl font-bold text-white/80">Estimated total</span>
            <span className="text-3xl font-extrabold text-gold">{formatPrice(total)}</span>
          </div>
          {total !== null && unpriced > 0 && (
            <p className="mx-auto mt-1 max-w-md text-sm font-semibold text-white/80">
              Not counting {unpriced} item{unpriced === 1 ? "" : "s"} with no listed price.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
