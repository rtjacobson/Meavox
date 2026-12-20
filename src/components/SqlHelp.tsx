"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy, ExternalLink } from "lucide-react";
import { SETUP_SQL, SQL_EDITOR_URL } from "@/lib/setupSql";

/** Shown when Supabase rejects a read/insert (usually missing RLS policies or columns). */
export default function SqlHelp({ message, sql = SETUP_SQL }: { message: string; sql?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the SQL is selectable below */
    }
  }

  return (
    <div role="alert" className="rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-red-950">
      <p className="flex items-start gap-2 text-base font-bold">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
        Supabase said: {message}
      </p>
      <p className="mt-2 text-sm">
        This usually means the tables need Row Level Security policies that let the <code>anon</code> key
        read and insert while we test. Paste this into the{" "}
        <a
          href={SQL_EDITOR_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-bold underline"
        >
          Supabase SQL Editor <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
        , click Run, then try again. It&apos;s safe to re-run and only creates what&apos;s missing.
      </p>
      <p className="mt-1 text-xs font-semibold">Testing only: this lets anyone insert rows. We&apos;ll lock it down once accounts exist.</p>
      <button
        type="button"
        onClick={copy}
        className="mt-3 flex min-h-12 items-center gap-2 rounded-xl bg-navy px-4 font-bold text-gold"
      >
        {copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
        {copied ? "Copied!" : "Copy SQL"}
      </button>
      <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-navy p-3 text-xs leading-relaxed text-white">
        {sql}
      </pre>
    </div>
  );
}
