import Link from "next/link";
import AuthNav from "./AuthNav";

export default function Header() {
  return (
    <header className="sticky top-0 z-30 bg-navy shadow-md">
      <div className="mx-auto flex h-16 w-full max-w-md md:max-w-2xl items-center px-4">
        <Link href="/" className="flex items-center gap-3 rounded-md" aria-label="Meavox home">
          {/* The logo file is a padded square (emblem on top, wordmark below);
              this tile crops to just the emblem so it stays sharp at header size. */}
          <span className="relative block h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/meavox-logo.jpg"
              alt=""
              width={2048}
              height={2048}
              className="absolute max-w-none"
              style={{ width: "208.33%", left: "-54.17%", top: "-35.4%" }}
            />
          </span>
          <span className="text-2xl font-extrabold tracking-tight text-gold">Meavox</span>
        </Link>
        <AuthNav />
      </div>
    </header>
  );
}
