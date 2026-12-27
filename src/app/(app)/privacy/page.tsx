export const metadata = { title: "Privacy Policy — Meavox" };

export default function PrivacyPage() {
  return (
    <article className="flex flex-col gap-4 text-navy">
      <h1 className="text-2xl font-extrabold">Privacy Policy</h1>
      <p className="text-sm text-navy/70">Last updated: December 2026</p>
      <p>Meavox is free and ad-free. Here is, in plain language, what we keep and why.</p>

      <h2 className="text-lg font-bold">What we store</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <b>Your account profile:</b> your email address (used to sign in), display name, and the city, state and country you
          choose to add, plus the points you earn.
        </li>
        <li>
          <b>Community menu submissions:</b> menus, items, prices, photos, sensory/accessibility ratings, and issue reports or
          feedback you send. Menu information you submit is visible to everyone who uses Meavox.
        </li>
        <li>
          <b>Contributor credit:</b> the leaderboard and restaurant pages show your first name and last initial, or a one-word
          display name. We don&apos;t show your email address, or a display name that just repeats the start of it.
        </li>
        <li>
          <b>Optional location:</b> if you allow it, your device&apos;s location is used only to sort nearby restaurants by
          distance and to look up a place through Google Places when you scan a menu. We don&apos;t keep a history of where you
          have been.
        </li>
      </ul>

      <h2 className="text-lg font-bold">What we don&apos;t do</h2>
      <p>
        We never sell your information, and we don&apos;t show ads or share your data with advertisers. Viewing menus and the
        Show Server screen needs no account.
      </p>

      <h2 className="text-lg font-bold">Services we use</h2>
      <p>
        Accounts and data are stored with Supabase. Place lookups use Google Places, and menu text or photos you submit may be
        processed by AI services to read menus and make placeholder photos. Feedback and issue reports, with your email address if
        we have it, are also copied to a Google Sheet and emailed to our support inbox through Resend.
      </p>

      <h2 className="text-lg font-bold">Your choices</h2>
      <p>
        You can edit your profile any time, and you can turn location off in your browser or device settings. To ask us to
        delete your account or data, use <b>Send feedback</b> in the footer and tell us how to reach you.
      </p>
    </article>
  );
}
