"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { categoryLabel } from "@/lib/feedbackCategories";
import {
  deleteModeration,
  loadFeedback,
  loadReports,
  reasonLabel,
  type FeedbackRow,
  type ReportRow,
} from "@/lib/moderation";

/** Admin-only inbox of reports and feedback. RLS also blocks everyone else from reading them. */
export default function ReportsAdmin() {
  const { isAdmin, loading } = useAuth();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    Promise.all([loadReports(), loadFeedback()])
      .then(([r, f]) => {
        setReports(r);
        setFeedback(f);
      })
      .catch((e: Error) => setError(e.message));
  }, [isAdmin]);

  async function remove(table: "reports" | "feedback", id: string) {
    try {
      await deleteModeration(table, id);
      if (table === "reports") setReports((p) => p.filter((r) => r.id !== id));
      else setFeedback((p) => p.filter((r) => r.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete that.");
    }
  }

  if (loading) return <p className="py-20 text-center text-lg font-semibold text-navy/70">Loading…</p>;
  if (!isAdmin) return <p className="py-20 text-center text-lg font-semibold text-navy/70">Admins only.</p>;

  const del = (table: "reports" | "feedback", id: string) => (
    <button
      type="button"
      onClick={() => remove(table, id)}
      aria-label="Delete"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-red-700 text-red-800"
    >
      <Trash2 className="h-5 w-5" aria-hidden />
    </button>
  );

  return (
    <div className="flex flex-col gap-5 text-navy">
      <h1 className="text-2xl font-extrabold">Reports ({reports.length})</h1>
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {error}
        </p>
      )}
      {reports.length === 0 && <p className="text-navy/70">No reports.</p>}
      {reports.map((r) => (
        <div key={r.id} className="flex items-start justify-between gap-3 rounded-2xl border-2 border-navy/10 p-3">
          <div className="min-w-0">
            <p className="font-bold">{reasonLabel(r.reason)}</p>
            {r.category && <p className="text-sm text-navy/70">{categoryLabel(r.category)}</p>}
            <Link href={`/r/${r.restaurant_id}`} className="font-semibold underline">
              {r.restaurant_name ?? "Restaurant"}
            </Link>
            {r.item_name && <span className="text-navy/70"> · {r.item_name}</span>}
            {r.note && <p className="mt-1 break-words text-sm">{r.note}</p>}
            <p className="mt-1 text-xs text-navy/70">{new Date(r.created_at).toLocaleString()}</p>
          </div>
          {del("reports", r.id)}
        </div>
      ))}

      <h2 className="mt-4 text-2xl font-extrabold">Feedback ({feedback.length})</h2>
      {feedback.length === 0 && <p className="text-navy/70">No feedback.</p>}
      {feedback.map((f) => (
        <div key={f.id} className="flex items-start justify-between gap-3 rounded-2xl border-2 border-navy/10 p-3">
          <div className="min-w-0">
            {f.category && <p className="font-bold">{categoryLabel(f.category)}</p>}
            <p className="break-words">{f.message}</p>
            {f.contact && <p className="mt-1 text-sm text-navy/70">{f.contact}</p>}
            <p className="mt-1 text-xs text-navy/70">
              {f.page} · {new Date(f.created_at).toLocaleString()}
            </p>
          </div>
          {del("feedback", f.id)}
        </div>
      ))}
    </div>
  );
}
