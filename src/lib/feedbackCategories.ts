/** Shared by the feedback/report forms, the /api/feedback route and the admin inbox. */
export const FEEDBACK_CATEGORIES = [
  { value: "bug", label: "Bug / Something broken" },
  { value: "feature", label: "Feature suggestion" },
  { value: "general", label: "General feedback" },
  { value: "restaurant_info", label: "Locked or flagged restaurant info" },
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]["value"];

export const categoryLabel = (v: string) => FEEDBACK_CATEGORIES.find((c) => c.value === v)?.label ?? v;

export const isFeedbackCategory = (v: unknown): v is FeedbackCategory => FEEDBACK_CATEGORIES.some((c) => c.value === v);
