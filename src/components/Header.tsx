import Link from "next/link";
import { Eye } from "lucide-react";

export default function Header() {
  return (
    <header className="sticky top-0 z-30 bg-navy shadow-md">
      <div className="mx-auto flex h-16 w-full max-w-md items-center justify-between px-4">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md"
          aria-label="Meavox home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gold">
            <Eye className="h-5 w-5 text-navy" aria-hidden />
          </span>
          <span className="text-2xl font-extrabold tracking-tight text-gold">
            Meavox
          </span>
        </Link>
        <span className="rounded-full border border-gold/40 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-gold-light">
          Free · No ads
        </span>
      </div>
    </header>
  );
}
