"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy, ExternalLink } from "lucide-react";
import { MIGRATION_SQL, SQL_EDITOR_URL } from "@/lib/setupSql";

/** Shown when Supabase rejects a read/insert (usually missing RLS policies or columns). */
export default function SqlHelp({ message, sql = MIGRATION_SQL }: { message: string; sql?: string }) {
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
        This usually means the database setup hasn&apos;t been run yet (or you&apos;re signed out). Paste this
        into the{" "}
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
      <p className="mt-1 text-xs font-semibold">Menus stay public to read; adding or editing needs a signed-in account.</p>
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
