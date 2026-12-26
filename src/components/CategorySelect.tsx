import { FEEDBACK_CATEGORIES, type FeedbackCategory } from "@/lib/feedbackCategories";

export default function CategorySelect({
  value,
  onChange,
}: {
  value: FeedbackCategory;
  onChange: (value: FeedbackCategory) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-bold text-navy">
      Category
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as FeedbackCategory)}
        className="min-h-12 w-full rounded-xl border-2 border-navy/20 bg-white px-3 text-base font-normal text-navy"
      >
        {FEEDBACK_CATEGORIES.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  );
}
