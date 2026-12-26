"use client";

import { useState } from "react";
import { Flag, Loader2, Check } from "lucide-react";
import Modal from "./Modal";
import SignInPrompt from "./SignInPrompt";
import CategorySelect from "./CategorySelect";
import type { FeedbackCategory } from "@/lib/feedbackCategories";
import { useAuth } from "@/lib/auth";
import { REPORT_REASONS, submitReport, type ReportReason } from "@/lib/moderation";

/** Subtle "Report issue" link for a restaurant (or one dish when menuItemId is given). Signed-in users only. */
export default function ReportButton({
  restaurantId,
  menuItemId,
  className = "",
}: {
  restaurantId: string;
  menuItemId?: string;
  className?: string;
}) {
  const { user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("restaurant_info");
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setCategory("restaurant_info");
    setReason(null);
    setNote("");
    setDone(false);
    setError(null);
  }

  async function send() {
    if (!user || !reason) return;
    setBusy(true);
    setError(null);
    try {
      await submitReport({ category, restaurantId, menuItemId, reason, note, page: window.location.pathname });
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send that report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => !loading && setOpen(true)}
        className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy/70 underline underline-offset-2 ${className}`}
      >
        <Flag className="h-4 w-4" aria-hidden />
        Report issue
      </button>
      {open && (
        <Modal title={menuItemId ? "Report this dish" : "Report this restaurant"} onClose={close}>
          {!user ? (
            <div className="mt-4">
              <SignInPrompt message="Sign in to report a problem." />
            </div>
          ) : done ? (
            <div className="mt-4">
              <p role="status" className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-base font-bold text-green-900">
                <Check className="h-5 w-5" aria-hidden />
                Thanks, we&apos;ll take a look.
              </p>
              <button
                type="button"
                onClick={close}
                className="mt-4 min-h-12 w-full rounded-xl bg-navy font-extrabold text-gold"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              <CategorySelect value={category} onChange={setCategory} />
              <div role="radiogroup" aria-label="What's wrong?" className="grid grid-cols-2 gap-2">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    role="radio"
                    aria-checked={reason === r.value}
                    onClick={() => setReason(r.value)}
                    className={`min-h-12 rounded-xl border-2 px-2 text-base font-bold ${
                      reason === r.value ? "border-navy bg-navy text-gold" : "border-navy/20 text-navy"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                Note (optional)
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                  rows={3}
                  className="w-full rounded-xl border-2 border-navy/20 px-3 py-2 text-base font-normal text-navy"
                />
              </label>
              {error && (
                <p role="alert" className="text-sm font-semibold text-red-800">
                  {error}
                </p>
              )}
              <button
                type="button"
                disabled={!reason || busy}
                onClick={send}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy font-extrabold text-gold disabled:opacity-50"
              >
                {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                Send report
              </button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
