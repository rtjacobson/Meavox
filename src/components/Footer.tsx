import Link from "next/link";
import FeedbackButton from "./FeedbackButton";

export default function Footer() {
  return (
    <footer className="border-t border-navy/10 px-4 pb-28 pt-3 text-sm text-navy/60">
      <nav aria-label="Footer" className="mx-auto flex w-full max-w-md md:max-w-2xl flex-wrap items-center justify-center gap-x-5">
        <Link href="/privacy" className="inline-flex min-h-11 items-center underline underline-offset-2">
          Privacy
        </Link>
        <Link href="/terms" className="inline-flex min-h-11 items-center underline underline-offset-2">
          Terms
        </Link>
        <FeedbackButton />
      </nav>
      <p className="text-center text-xs text-navy/50">© 2026 Meavox. All rights reserved.</p>
    </footer>
  );
}
