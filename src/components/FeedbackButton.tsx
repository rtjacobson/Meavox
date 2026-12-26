"use client";

import { useState } from "react";
import { Loader2, Check } from "lucide-react";
import Modal from "./Modal";
import CategorySelect from "./CategorySelect";
import type { FeedbackCategory } from "@/lib/feedbackCategories";
import { useAuth } from "@/lib/auth";
import { submitFeedback } from "@/lib/moderation";

export default function FeedbackButton() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("general");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setCategory("general");
    setMessage("");
    setContact("");
    setDone(false);
    setError(null);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await submitFeedback({ category, message, contact, page: window.location.pathname });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center underline underline-offset-2">
        Send feedback
      </button>
      {open && (
        <Modal title="Send feedback" onClose={close}>
          {done ? (
            <div className="mt-4">
              <p role="status" className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-base font-bold text-green-900">
                <Check className="h-5 w-5" aria-hidden />
                Thank you! We read every note.
              </p>
              <button type="button" onClick={close} className="mt-4 min-h-12 w-full rounded-xl bg-navy font-extrabold text-gold">
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={send} className="mt-4 flex flex-col gap-3">
              <CategorySelect value={category} onChange={setCategory} />
              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                What&apos;s on your mind?
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={2000}
                  rows={4}
                  required
                  className="w-full rounded-xl border-2 border-navy/20 px-3 py-2 text-base font-normal text-navy"
                />
              </label>
              {!user && (
                <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                  Email (optional, if you&apos;d like a reply)
                  <input
                    type="email"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    maxLength={200}
                    className="w-full rounded-xl border-2 border-navy/20 px-3 py-3 text-base font-normal text-navy"
                  />
                </label>
              )}
              {error && (
                <p role="alert" className="text-sm font-semibold text-red-800">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={busy || !message.trim()}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy font-extrabold text-gold disabled:opacity-50"
              >
                {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                Send
              </button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
