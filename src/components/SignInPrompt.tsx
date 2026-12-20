"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn } from "lucide-react";

/** Gentle "please sign in" card shown when a signed-out visitor taps an edit/upload/generate action. */
export default function SignInPrompt({ message }: { message: string }) {
  const pathname = usePathname();
  return (
    <div role="alert" className="rounded-2xl border-2 border-gold bg-gold-light p-4 text-navy">
      <p className="text-base font-bold">{message}</p>
      <p className="mt-1 text-sm text-navy/70">
        Viewing menus and the Show Server screen is always free, with no account needed.
      </p>
      <Link
        href={`/login?next=${encodeURIComponent(pathname || "/")}`}
        className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-navy px-5 font-bold text-gold"
      >
        <LogIn className="h-5 w-5" aria-hidden />
        Sign in or create an account
      </Link>
    </div>
  );
}
