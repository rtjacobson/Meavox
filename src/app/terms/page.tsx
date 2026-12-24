export const metadata = { title: "Terms of Service — Meavox" };

export default function TermsPage() {
  return (
    <article className="flex flex-col gap-4 text-navy">
      <h1 className="text-2xl font-extrabold">Terms of Service</h1>
      <p className="text-sm text-navy/70">Last updated: December 2026</p>
      <p>By using Meavox you agree to these simple terms.</p>

      <h2 className="text-lg font-bold">Community-submitted information</h2>
      <p>
        Menus, prices, ingredients, dietary tags, photos and sensory ratings are submitted by the community and may be out of
        date or wrong. <b>Prices and ingredients may vary, so always verify with your server</b>, especially for allergies and
        dietary needs. Meavox is a communication aid, not a source of medical or allergy advice.
      </p>

      <h2 className="text-lg font-bold">AI placeholder photos</h2>
      <p>
        Some dish photos are AI-generated placeholders. They show roughly what a dish might look like, not the actual plate
        served. Real photos from diners replace them when available.
      </p>

      <h2 className="text-lg font-bold">Your contributions</h2>
      <p>
        Only submit information and photos you have the right to share, and keep them accurate and respectful. By submitting
        content you let Meavox display it to other users. We may edit or remove content, and we may limit accounts that misuse
        the service.
      </p>

      <h2 className="text-lg font-bold">No warranty</h2>
      <p>
        Meavox is provided &ldquo;as is&rdquo; without guarantees of accuracy or availability, and we aren&apos;t responsible
        for decisions made from information in the app. See the Privacy Policy for how we handle your data.
      </p>
    </article>
  );
}
