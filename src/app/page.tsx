import Link from "next/link";
import { Camera, UtensilsCrossed } from "lucide-react";
import PendingClaimsLink from "@/components/PendingClaimsLink";
import NearbyRestaurants from "@/components/NearbyRestaurants";

export default function Home() {
  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl bg-navy p-5 text-white">
        <h1 className="text-2xl font-extrabold leading-tight">
          See the food. <span className="text-gold">Show the server.</span>
        </h1>
        <p className="mt-2 text-base text-white/80">
          Real-looking photos, prices, and accessibility details for every
          menu — free, no ads, built by diners like you.
        </p>
      </section>

      <PendingClaimsLink variant="banner" />

      <NearbyRestaurants />

      <Link
        href="/scan"
        className="flex min-h-14 items-center justify-center gap-3 rounded-2xl border-2 border-navy bg-white px-5 text-lg font-bold text-navy active:bg-navy/5"
      >
        <Camera className="h-6 w-6" aria-hidden />
        Scan New Menu (+100 pts)
      </Link>

      <Link
        href="/menu"
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold text-navy underline underline-offset-4"
      >
        <UtensilsCrossed className="h-5 w-5" aria-hidden />
        Try the sample menu
      </Link>
    </div>
  );
}
