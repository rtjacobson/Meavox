"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Lock } from "lucide-react";
import SqlHelp from "./SqlHelp";
import PriceField from "./PriceField";
import { formatPrice, parsePrice, priceToInput } from "@/lib/price";
import { PRICE_SQL } from "@/lib/setupSql";
import { compressImage } from "@/lib/compressImage";
import { DbError, replaceItemPhoto, updateMenuItem } from "@/lib/menuDb";
import { DIETARY_TAGS } from "@/lib/dietary";
import type { DietaryTag, MenuItem } from "@/lib/types";

const ALL_TAGS = DIETARY_TAGS.map(({ tag, label }) => ({ tag, label: tag === "Spicy" ? label : `${tag} · ${label}` }));

const field = "mt-1 min-h-12 w-full rounded-xl border-2 border-navy/20 bg-white px-3 text-lg text-navy";

const FrozenNote = ({ children }: { children: string }) => (
  <p className="flex items-center gap-1.5 text-sm font-semibold text-navy/70">
    <Lock className="h-4 w-4 shrink-0" aria-hidden />
    {children}
  </p>
);

/** Edit form + real-photo upload, shown inside the item detail view. */
export default function ItemEditor({
  item,
  categories,
  onSaved,
  onCancel,
  onEarned,
  asOwner = false,
  photoFrozen = false,
  priceFrozen = false,
}: {
  item: MenuItem;
  /** The owner locked the photo / price and the viewer can't change it. */
  photoFrozen?: boolean;
  priceFrozen?: boolean;
  /** Photo uploads count as official owner photos (verified owner only). */
  asOwner?: boolean;
  categories: string[];
  onSaved: (updated: MenuItem) => void;
  onCancel: () => void;
  /** Called with the points a save or photo upload just earned. */
  onEarned?: (points: number) => void;
}) {
  const [name, setName] = useState(item.name);
  const [description, setDescription] = useState(item.description);
  const [price, setPrice] = useState(priceToInput(item.price));
  const [category, setCategory] = useState(item.category);
  const [tags, setTags] = useState<DietaryTag[]>(item.tags);
  const [busy, setBusy] = useState<"save" | "photo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsSql, setNeedsSql] = useState(false);
  const [needsPriceSql, setNeedsPriceSql] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState(item); // reflects a photo uploaded during this edit

  function fail(e: unknown) {
    const err = e instanceof DbError ? e : null;
    const priceRequired = err?.code === "23502" && /"price"/.test(err.message);
    setNeedsPriceSql(priceRequired);
    setNeedsSql(priceRequired || err?.code === "rls-update" || err?.code === "rls-storage" || err?.code === "23514");
    setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setBusy("photo");
    setError(null);
    setNotice(null);
    try {
      const blob = await compressImage(file, "dish");
      const { url, points } = await replaceItemPhoto(item.id, blob, current.image_source, asOwner ? "owner" : "community");
      const next = { ...current, image_url: url, image_source: asOwner ? ("owner" as const) : ("community" as const) };
      setCurrent(next);
      onSaved(next);
      if (points > 0) onEarned?.(points);
      setNotice(points > 0 ? `Real photo saved. +${points} pts!` : "Real photo saved. Thanks!");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function save() {
    const p = parsePrice(price);
    if (!name.trim()) return setError("The item needs a name.");
    if (p === undefined) return setError("Enter a price like 4.50, 0 for free, or leave it blank.");
    setBusy("save");
    setError(null);
    setNotice(null);
    try {
      const edits = { name, description, price: p, category, tags };
      const points = await updateMenuItem(item.id, edits, {
        name: item.name,
        description: item.description,
        price: item.price,
        category: item.category,
        tags: item.tags,
      });
      if (points > 0) onEarned?.(points);
      onSaved({
        ...current,
        name: edits.name.trim(),
        description: edits.description.trim(),
        price: edits.price,
        category: edits.category.trim() || "Menu",
        tags,
      });
      onCancel();
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  }

  const toggle = (t: DietaryTag) => setTags((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-xl font-extrabold text-navy">Edit item</h3>

      {photoFrozen ? (
        <FrozenNote>The owner locked this photo.</FrozenNote>
      ) : (
      <div className="rounded-2xl border-2 border-dashed border-navy/25 p-3">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => onPhoto(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => fileRef.current?.click()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy px-4 font-bold text-gold disabled:opacity-60"
        >
          {busy === "photo" ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
          {busy === "photo" ? "Uploading…" : "Upload Real Photo"}
          <span className="text-xs font-semibold text-gold/80">(+25 pts)</span>
        </button>
        <p className="mt-2 text-xs text-navy/70">Replaces the current picture right away.</p>
      </div>
      )}

      <label className="text-sm font-bold text-navy">
        Name
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="text-sm font-bold text-navy">
        Description
        <textarea className={`${field} py-2`} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 items-start gap-3">
        {priceFrozen ? (
          <div className="flex flex-col gap-1 text-sm font-bold text-navy">
            Price
            <span className="flex min-h-12 items-center text-lg font-normal">{formatPrice(item.price)}</span>
            <FrozenNote>Locked by the owner.</FrozenNote>
          </div>
        ) : (
          <PriceField value={price} onChange={setPrice} invalid={parsePrice(price) === undefined} />
        )}
        <label className="text-sm font-bold text-navy">
          Category
          <input className={field} list="item-categories" value={category} onChange={(e) => setCategory(e.target.value)} />
          <datalist id="item-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
      </div>

      <fieldset>
        <legend className="text-sm font-bold text-navy">Dietary tags</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {ALL_TAGS.map(({ tag, label }) => (
            <button
              key={tag}
              type="button"
              role="checkbox"
              aria-checked={tags.includes(tag)}
              onClick={() => toggle(tag)}
              className={`min-h-11 rounded-xl border-2 px-3 text-sm font-bold ${
                tags.includes(tag) ? "border-navy bg-navy text-gold" : "border-navy/20 text-navy"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      {notice && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm font-bold text-green-900">{notice}</p>}
      {error && (needsSql ? <SqlHelp message={error} sql={needsPriceSql ? PRICE_SQL : undefined} /> : (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-950">{error}</p>
      ))}

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy !== null}
          className="min-h-14 rounded-2xl border-2 border-navy/30 px-5 text-lg font-bold text-navy disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={busy !== null}
          className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-navy px-3 text-lg font-extrabold text-gold disabled:opacity-60"
        >
          {busy === "save" && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
          Save Changes <span className="text-xs font-semibold text-gold/80">(+10 pts)</span>
        </button>
      </div>
    </div>
  );
}
