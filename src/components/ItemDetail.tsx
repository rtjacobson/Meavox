"use client";

import { useEffect, useRef, useState } from "react";
import { X, Minus, Plus, Pencil, Lock, Loader2, Volume2, Square, Trash2 } from "lucide-react";
import { FoodImage, SourceBadge } from "./MenuCard";
import ItemEditor from "./ItemEditor";
import PhotoActions from "./PhotoActions";
import SignInPrompt from "./SignInPrompt";
import ReportButton from "./ReportButton";
import FavoriteButton from "./FavoriteButton";
import SqlHelp from "./SqlHelp";
import { useAuth } from "@/lib/auth";
import { formatPrice } from "@/lib/price";
import { setItemLock, softDeleteMenuItem, type ItemLock } from "@/lib/menuDb";
import { HISTORY_LOCKING_SQL } from "@/lib/setupSql";
import { TAG_LABELS, TAG_STYLES } from "@/lib/dietary";
import type { MenuItem } from "@/lib/types";

/** Reads the dish aloud with the browser's built-in voice. Unmounting (or a new item, via `key`) stops it. */
function ReadAloud({ name, text }: { name: string; text: string }) {
  const [speaking, setSpeaking] = useState(false);
  // Also keeps the utterance alive (Chrome can drop its events otherwise) and ignores events from cancelled ones.
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  function stop() {
    if (!current.current) return;
    current.current = null;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  useEffect(() => {
    if (!supported) return;
    const cancel = () => {
      if (!current.current) return;
      current.current = null;
      window.speechSynthesis.cancel();
      setSpeaking(false);
    };
    // A reload or tab close skips React cleanup, and some browsers keep talking.
    window.addEventListener("pagehide", cancel);
    return () => {
      window.removeEventListener("pagehide", cancel);
      cancel();
    };
  }, [supported]);

  function speak() {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = utterance.onerror = () => {
      if (current.current !== utterance) return;
      current.current = null;
      setSpeaking(false);
    };
    window.speechSynthesis.cancel();
    current.current = utterance;
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  if (!supported) return null;
  const Icon = speaking ? Square : Volume2;
  return (
    <button
      type="button"
      onClick={speaking ? stop : speak}
      aria-label={speaking ? `Stop reading ${name}` : `Listen: read ${name} aloud`}
      aria-pressed={speaking}
      className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-navy/30 px-4 text-sm font-bold text-navy"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {speaking ? "Stop" : "Listen"}
    </button>
  );
}

const LOCK_TOGGLES: { key: ItemLock; label: string }[] = [
  { key: "isLocked", label: "Lock whole item" },
  { key: "photoLocked", label: "Lock photo" },
  { key: "priceLocked", label: "Lock price" },
];

export default function ItemDetail({
  item,
  onClose,
  onAdd,
  onSaved,
  onDeleted,
  menuClaimed = false,
  categories = [],
  restaurantId,
  canEdit = true,
  isManager = false,
  isOwner = false,
}: {
  item: MenuItem;
  /** False when the menu is locked and the viewer isn't the owner or an admin. */
  canEdit?: boolean;
  /** Verified owner or admin: may lock the item and edit it while locked. */
  isManager?: boolean;
  /** Verified owner of this menu (not merely an admin): photo uploads are saved as owner photos. */
  isOwner?: boolean;
  onClose: () => void;
  onAdd: (qty: number, sizeIndex: number) => void;
  /** Provided only for saved (database) items; enables "Edit item / Replace photo". */
  onSaved?: (updated: MenuItem) => void;
  /** Called after the item is removed from the menu. */
  onDeleted?: (id: string) => void;
  /** The restaurant has a verified owner. */
  menuClaimed?: boolean;
  categories?: string[];
  /** Saved restaurant this dish belongs to; enables "Report issue". */
  restaurantId?: string;
}) {
  const { user, loading } = useAuth();
  const [editing, setEditing] = useState(false);
  const [needSignIn, setNeedSignIn] = useState(false);
  const [earned, setEarned] = useState(0);
  const [qty, setQty] = useState(1);
  const [sizeIndex, setSizeIndex] = useState(item.sizes ? item.sizes.length - 1 : 0);

  // Move keyboard / screen-reader focus into the dialog, and back to the card on close.
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<{ message: string; sql: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const itemLocked = !!item.isLocked && !isManager;
  const editable = canEdit && !itemLocked;
  const photoFrozen = !!item.photoLocked && !isManager;
  const priceFrozen = !!item.priceLocked && !isManager;
  const deletable = editable && !photoFrozen && !priceFrozen;

  // What's locked, for the badge and for explaining to other people why they can't change it.
  const lockedParts = !canEdit
    ? "this menu"
    : item.isLocked
      ? "this item"
      : [item.photoLocked && "the photo", item.priceLocked && "the price"].filter(Boolean).join(" and ");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong. Please try again.";
      // Missing column or function: the latest SQL hasn't been run.
      setActionError({ message, sql: /column|function|schema cache/i.test(message) });
    } finally {
      setBusy(false);
    }
  }

  const toggleLock = (key: ItemLock) =>
    run(async () => {
      await setItemLock(item.id, key, !item[key]);
      onSaved?.({ ...item, [key]: !item[key] });
    });

  const remove = () =>
    run(async () => {
      await softDeleteMenuItem(item.id);
      onDeleted?.(item.id);
    });

  const price = item.sizes ? item.sizes[sizeIndex].price : item.price;

  // Name, price (for the selected size), description, then dietary notes, one sentence each.
  const spoken = [
    item.name,
    [item.sizes?.[sizeIndex].label, formatPrice(price)].filter(Boolean).join(", "),
    item.description,
    item.tags.length > 0 && `Dietary notes: ${item.tags.map((t) => TAG_LABELS[t]).join(", ")}`,
  ]
    .filter(Boolean)
    .map((part) => String(part).trim().replace(/[.!?]*$/, "."))
    .join(" ");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      className="fixed inset-0 z-50 bg-white md:flex md:items-center md:justify-center md:bg-navy/60 md:p-6"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="relative mx-auto flex h-full w-full flex-col overflow-hidden bg-white md:h-auto md:max-h-[90vh] md:max-w-lg md:rounded-2xl md:shadow-2xl">
      <button
        ref={closeButton}
        type="button"
        onClick={onClose}
        aria-label="Close details"
        className="absolute right-3 top-3 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-navy text-white shadow-lg"
      >
        <X className="h-7 w-7" aria-hidden />
      </button>
      {restaurantId && (
        <FavoriteButton
          kind="item"
          id={item.id}
          name={item.name}
          restaurantId={restaurantId}
          className="absolute right-[4.25rem] top-3 z-10"
        />
      )}
      <div className="flex-1 overflow-y-auto">
      <div className="relative">
        <FoodImage item={item} className="aspect-[4/3] w-full max-h-[50vh] object-cover md:max-h-[55vh]" />
        <div className="absolute left-3 top-3">
          <SourceBadge source={item.image_source} />
        </div>
      </div>

      <div className="mx-auto w-full max-w-md px-4 py-5">
        {editing && editable && onSaved ? (
          <ItemEditor
            item={item}
            asOwner={isOwner}
            photoFrozen={photoFrozen}
            priceFrozen={priceFrozen}
            categories={categories}
            onSaved={onSaved}
            onCancel={() => setEditing(false)}
            onEarned={(p) => setEarned((n) => n + p)}
          />
        ) : (
        <>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-3xl font-extrabold leading-tight text-navy">{item.name}</h2>
          <p
            className={
              price === null
                ? "shrink-0 py-1 text-sm font-semibold text-navy/70"
                : "shrink-0 rounded-xl bg-gold px-3 py-1 text-2xl font-extrabold text-navy"
            }
          >
            {formatPrice(price)}
          </p>
        </div>
        {lockedParts && (
          <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-navy/10 px-2.5 py-1 text-xs font-semibold text-navy/70">
            <Lock className="h-3 w-3" aria-hidden />
            {menuClaimed ? "Owner verified / Locked" : "Locked"}
          </p>
        )}
        <p className="mt-3 text-lg text-navy/80">{item.description}</p>
        <ReadAloud key={item.id} name={item.name} text={spoken} />

        {item.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {item.tags.map((t) => (
              <span key={t} className={`rounded-lg px-3 py-1 text-sm font-bold ${TAG_STYLES[t]}`}>
                {t} · {TAG_LABELS[t]}
              </span>
            ))}
          </div>
        )}

        {item.sizes && (
          <div className="mt-5 flex gap-2" role="radiogroup" aria-label="Size">
            {item.sizes.map((s, i) => (
              <button
                key={s.label}
                type="button"
                role="radio"
                aria-checked={sizeIndex === i}
                onClick={() => setSizeIndex(i)}
                className={`min-h-12 flex-1 rounded-xl border-2 text-lg font-bold ${
                  sizeIndex === i ? "border-navy bg-navy text-gold" : "border-navy/20 text-navy"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {earned > 0 && (
          <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-base font-bold text-green-900">
            Thank you! You earned +{earned} pts.
          </p>
        )}

        {onSaved && editable && !photoFrozen && !item.image_url && (
          <PhotoActions item={item} asOwner={isOwner} onSaved={onSaved} onEarned={(p) => setEarned((n) => n + p)} />
        )}

        {onSaved && !isManager && lockedParts && (
          <div className="mt-8 rounded-xl bg-navy/5 p-3 text-sm text-navy">
            <p>
              The {menuClaimed ? "verified owner" : "site team"} locked {lockedParts}, so you can&apos;t{" "}
              {editable ? "change that or delete this dish" : "edit or delete this dish"}.
              {restaurantId && (
                <>
                  {" "}
                  Spot a mistake? Use <b>Report issue → Locked or flagged restaurant info</b>.
                </>
              )}
            </p>
            {restaurantId && (
              <ReportButton restaurantId={restaurantId} menuItemId={item.id} />
            )}
          </div>
        )}
        {onSaved && editable && (
          <button
            type="button"
            onClick={() => {
              if (loading) return;
              if (!user) return setNeedSignIn(true);
              setEditing(true);
            }}
            className="mt-8 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy/70 underline underline-offset-2"
          >
            <Pencil className="h-4 w-4" aria-hidden />
            Edit item / Replace photo
          </button>
        )}
        {onSaved && isManager && (
          <fieldset className="mt-3">
            <legend className="text-sm font-bold text-navy">Owner locks</legend>
            {LOCK_TOGGLES.map(({ key, label }) => (
              <label key={key} className="flex min-h-11 items-center gap-3 text-sm font-semibold text-navy">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-navy"
                  checked={!!item[key]}
                  disabled={busy}
                  onChange={() => toggleLock(key)}
                />
                {label}
              </label>
            ))}
          </fieldset>
        )}
        {onDeleted && deletable && user && (
          <div className="mt-1">
            {confirmDelete ? (
              <div role="alertdialog" aria-label={`Confirm delete ${item.name}`} className="rounded-xl border-2 border-red-300 p-3">
                <p className="text-sm font-bold text-navy">
                  Remove &ldquo;{item.name}&rdquo; from the menu? The owner or an admin can restore it.
                </p>
                <div className="mt-2 flex gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-11 flex-1 rounded-xl border-2 border-navy/30 font-bold text-navy"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={remove}
                    className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-red-700 font-bold text-white disabled:opacity-70"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    Delete item
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-red-800 underline underline-offset-2"
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                Delete item
              </button>
            )}
          </div>
        )}
        {actionError &&
          (actionError.sql ? (
            <SqlHelp message={actionError.message} sql={HISTORY_LOCKING_SQL} />
          ) : (
            <p role="alert" className="mt-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-950">{actionError.message}</p>
          ))}
        {onSaved && restaurantId && (isManager || !lockedParts) && (
          <div>
            <ReportButton restaurantId={restaurantId} menuItemId={item.id} />
          </div>
        )}
        {needSignIn && !user && (
          <div className="mt-4">
            <SignInPrompt message="Sign in to edit this item or add a photo. Fixes earn 10 points; real photos earn 25." />
          </div>
        )}
        </>
        )}
      </div>
      </div>

      {!editing && (
      <div className="border-t border-navy/10 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-md items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={`One less ${item.name}`}
              disabled={qty <= 1}
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-navy/30 text-navy disabled:opacity-30"
            >
              <Minus className="h-6 w-6" aria-hidden />
            </button>
            <span className="w-8 text-center text-2xl font-extrabold text-navy">{qty}</span>
            <button
              type="button"
              aria-label={`One more ${item.name}`}
              onClick={() => setQty((q) => Math.min(20, q + 1))}
              className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-navy/30 text-navy"
            >
              <Plus className="h-6 w-6" aria-hidden />
            </button>
          </div>
          <button
            type="button"
            onClick={() => onAdd(qty, sizeIndex)}
            className="min-h-14 flex-1 whitespace-nowrap rounded-2xl bg-navy px-2 text-base font-extrabold text-gold shadow-lg active:scale-[0.99]"
          >
            Add to Order{price !== null && ` · ${formatPrice(price * qty)}`}
          </button>
        </div>
      </div>
      )}
      </div>
    </div>
  );
}
