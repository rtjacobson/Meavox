"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import SqlHelp from "./SqlHelp";
import SignInPrompt from "./SignInPrompt";
import { authHeader, useAuth } from "@/lib/auth";
import type { MenuItem } from "@/lib/types";

const BATCH_SIZE = 3; // items per batch (each one is generated one at a time)
const ITEM_GAP_MS = 800; // pause between items
const BATCH_GAP_MS = 3000; // longer rest between batches, to stay under rate limits

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Problem = { message: string; sql: boolean } | null;

/** "Generate missing photos" — only renders while some item has no image_url. */
export default function GeneratePhotos({
  items,
  onImage,
}: {
  items: MenuItem[];
  onImage: (id: string, url: string) => void;
}) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState(0);
  const [problem, setProblem] = useState<Problem>(null);
  const { user, loading, isAdmin } = useAuth();
  const [needSignIn, setNeedSignIn] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const running = useRef(false);

  const missing = items.filter((i) => !i.image_url);
  // Batch generation is admin-only so a tester can't burn through the AI image cap in one click.
  if (!isAdmin || (missing.length === 0 && !progress)) return null;

  async function run() {
    if (running.current) return;
    running.current = true;
    setConfirming(false);
    const queue = missing.map((i) => i.id); // snapshot: items finishing mid-run don't shift the count
    setProblem(null);
    setFailed(0);
    setProgress({ done: 0, total: queue.length });
    let misses = 0;

    for (let n = 0; n < queue.length; n++) {
      if (n > 0) await sleep(n % BATCH_SIZE === 0 ? BATCH_GAP_MS : ITEM_GAP_MS);
      try {
        const res = await fetch("/api/generate-item-image", {
          method: "POST",
          headers: { "content-type": "application/json", ...(await authHeader()) },
          body: JSON.stringify({ itemId: queue[n] }),
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.imageUrl) {
          onImage(queue[n], body.imageUrl);
        } else {
          const message = body.error || "Couldn't generate a photo.";
          if (body.code === "rls-storage" || body.code === "rls-update") {
            setProblem({ message, sql: true });
            break; // every remaining item would fail the same way
          }
          if (res.status === 401) {
            setNeedSignIn(true);
            break;
          }
          if (res.status === 429 || res.status === 402 || res.status === 503 || (res.status === 502 && /key/i.test(message))) {
            setProblem({ message, sql: false });
            break; // rate-limited or misconfigured: stop instead of hammering
          }
          misses++;
          setFailed(misses);
        }
      } catch {
        setProblem({ message: "Couldn't reach the server. Check your connection and try again.", sql: false });
        break;
      }
      setProgress({ done: n + 1, total: queue.length });
    }
    running.current = false;
    setProgress(null);
  }

  return (
    <div className="flex flex-col gap-3">
      {confirming && !progress && (
        <div role="alertdialog" aria-label="Confirm batch photo generation" className="rounded-2xl border-2 border-navy bg-white p-4">
          <p className="text-base font-bold text-navy">
            Generate all {missing.length} missing AI photos? This uses your Gemini API credits.
          </p>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-12 flex-1 rounded-xl border-2 border-navy/30 font-bold text-navy"
            >
              Cancel
            </button>
            <button type="button" onClick={run} className="min-h-12 flex-1 rounded-xl bg-navy font-extrabold text-gold">
              Generate All
            </button>
          </div>
        </div>
      )}
      {missing.length > 0 && !confirming && (
        <button
          type="button"
          onClick={() => {
            if (loading) return;
            if (!user) return setNeedSignIn(true);
            setConfirming(true);
          }}
          disabled={!!progress}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-navy bg-white px-4 text-lg font-extrabold text-navy disabled:opacity-80"
        >
          {progress ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              <span role="status" aria-live="polite">
                Generating {Math.min(progress.done + 1, progress.total)} of {progress.total}…
              </span>
            </>
          ) : (
            <>
              <ImagePlus className="h-5 w-5" aria-hidden />
              Generate missing photos ({missing.length})
            </>
          )}
        </button>
      )}
      {needSignIn && <SignInPrompt message="Sign in to generate photos." />}
      {failed > 0 && !progress && (
        <p className="text-sm font-semibold text-red-800">
          {failed} {failed === 1 ? "photo" : "photos"} couldn&apos;t be generated. Tap the button to retry.
        </p>
      )}
      {problem && (problem.sql ? <SqlHelp message={problem.message} /> : (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-950">{problem.message}</p>
      ))}
    </div>
  );
}
