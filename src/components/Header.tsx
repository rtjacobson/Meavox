import Link from "next/link";
import AuthNav from "./AuthNav";
import BrandMark from "./BrandMark";

export default function Header() {
  return (
    <header className="sticky top-0 z-30 bg-navy shadow-md">
      <div className="mx-auto flex h-16 w-full max-w-md md:max-w-2xl items-center px-4">
        <Link href="/" className="flex items-center gap-3 rounded-md" aria-label="Meavox home">
          <BrandMark />
          <span className="text-2xl font-extrabold tracking-tight text-gold">Meavox</span>
        </Link>
        <AuthNav />
      </div>
    </header>
  );
}
