/** Admin-only marker for hidden test restaurants (render it only when isAdmin). */
export default function TestBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-navy px-2 py-0.5 align-middle text-xs font-extrabold uppercase tracking-wide text-gold">
      Test
    </span>
  );
}
