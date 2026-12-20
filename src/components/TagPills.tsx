import { TAG_LABELS, TAG_STYLES } from "@/lib/dietary";
import type { DietaryTag } from "@/lib/types";

/** Compact pills (short code only) for menu cards. Renders nothing when there are no tags. */
export default function TagPills({ tags, className = "" }: { tags: DietaryTag[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-1 ${className}`} aria-label={`Dietary: ${tags.map((t) => TAG_LABELS[t]).join(", ")}`}>
      {tags.map((t) => (
        <li key={t} title={TAG_LABELS[t]} className={`rounded-md px-1.5 py-0.5 text-[11px] font-extrabold leading-none ${TAG_STYLES[t]}`}>
          {t}
        </li>
      ))}
    </ul>
  );
}
