import Link from "next/link";
import { Camera, ArrowLeft } from "lucide-react";

export default function ScanPage() {
  return (
    <div className="flex flex-col items-center gap-5 pt-8 text-center">
      <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gold/20">
        <Camera className="h-10 w-10 text-navy" aria-hidden />
      </span>
      <h1 className="text-2xl font-extrabold text-navy">Scan a Menu</h1>
      <p className="text-navy/70">
        Coming next: photograph every menu page, review and fix the items, and
        Meavox will create one literal photo per dish for everyone to use.
      </p>
      <Link
        href="/"
        className="flex min-h-12 items-center gap-2 rounded-xl bg-navy px-5 font-bold text-white"
      >
        <ArrowLeft className="h-5 w-5" aria-hidden />
        Back home
      </Link>
    </div>
  );
}
