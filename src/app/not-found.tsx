import Link from "next/link";
import AppShell from "@/components/AppShell";

export default function NotFound() {
  return (
    <AppShell>
      <h1 className="text-2xl font-extrabold text-navy">Page not found</h1>
      <p className="mt-2 text-navy/70">
        <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-2">
          Back to Meavox home
        </Link>
      </p>
    </AppShell>
  );
}
