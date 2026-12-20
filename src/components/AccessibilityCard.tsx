"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Accessibility as WheelchairIcon,
  Armchair,
  Baby,
  Bath,
  Check,
  ChevronDown,
  HeartHandshake,
  Loader2,
  Pencil,
  Sun,
  Trees,
  Users,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import SqlHelp from "./SqlHelp";
import SignInPrompt from "./SignInPrompt";
import { useAuth } from "@/lib/auth";
import {
  EMPTY_ACCESSIBILITY,
  NOTE_MAX,
  SEATING_TYPES,
  hasAnyInfo,
  loadAccessibility,
  saveAccessibility,
  type Accessibility,
  type AccessibilityRecord,
  type LightingVibe,
  type NoiseLevel,
  type SeatingType,
} from "@/lib/accessibilityDb";
import { ACCESSIBILITY_SQL } from "@/lib/setupSql";
import { POINTS } from "@/lib/points";

const NOISE: { value: NoiseLevel; label: string; Icon: typeof Volume1 }[] = [
  { value: "quiet", label: "Quiet", Icon: VolumeX },
  { value: "moderate", label: "Moderate", Icon: Volume1 },
  { value: "loud", label: "Loud", Icon: Volume2 },
];
const LIGHTING: { value: LightingVibe; label: string }[] = [
  { value: "dim", label: "Dim" },
  { value: "normal", label: "Normal" },
  { value: "bright", label: "Bright" },
];
const SEATING: Record<SeatingType, { label: string; Icon: typeof Armchair }> = {
  booths: { label: "Booths", Icon: Armchair },
  spacious_tables: { label: "Roomy tables", Icon: Users },
  outdoor: { label: "Outdoor", Icon: Trees },
  high_chairs: { label: "High chairs", Icon: Baby },
};

function Pill({ children, tone = "navy" }: { children: ReactNode; tone?: "navy" | "gold" }) {
  return (
    <span
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-bold ${
        tone === "gold" ? "bg-gold-light text-navy" : "bg-navy/10 text-navy"
      }`}
    >
      {children}
    </span>
  );
}

/** Tappable choice chip. Tapping the selected one again clears it. */
function Choice({
  on,
  onClick,
  children,
  kind = "radio",
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  kind?: "radio" | "check";
}) {
  return (
    <button
      type="button"
      role={kind === "radio" ? "radio" : "checkbox"}
      aria-checked={on}
      onClick={onClick}
      className={`inline-flex min-h-12 items-center gap-1.5 rounded-full border-2 px-4 text-base font-bold ${
        on ? "border-gold bg-gold text-navy" : "border-navy/20 bg-white text-navy"
      }`}
    >
      {children}
    </button>
  );
}

function summary(a: Accessibility): string {
  const bits: string[] = [];
  if (a.noise_level) bits.push(NOISE.find((n) => n.value === a.noise_level)!.label + " noise");
  if (a.wheelchair_accessible) bits.push("Wheelchair OK");
  if (a.seating_type.length) bits.push(SEATING[a.seating_type[0]].label);
  if (a.lighting_vibe) bits.push(LIGHTING.find((l) => l.value === a.lighting_vibe)!.label + " light");
  return bits.slice(0, 3).join(" · ") || "Notes from other families";
}

export default function AccessibilityCard({ restaurantId }: { restaurantId: string }) {
  const { user } = useAuth();
  const [record, setRecord] = useState<AccessibilityRecord | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [needSignIn, setNeedSignIn] = useState(false);
  const [draft, setDraft] = useState<Accessibility>(EMPTY_ACCESSIBILITY);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [thanks, setThanks] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAccessibility(restaurantId)
      .then((r) => {
        if (cancelled) return;
        setRecord(r);
        setLoaded(true);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setLoadError(e.message);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [restaurantId]);

  function startEdit() {
    if (!user) {
      setNeedSignIn(true);
      setOpen(true);
      return;
    }
    setNeedSignIn(false);
    setThanks(null);
    setSaveError(null);
    setDraft(record ? { ...record } : EMPTY_ACCESSIBILITY);
    setEditing(true);
    setOpen(true);
  }

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const { record: saved, points } = await saveAccessibility(restaurantId, draft, record);
      setRecord(saved);
      setEditing(false);
      setThanks(points > 0 ? `Thank you! +${points} pts for helping other families.` : "Saved. Thank you!");
    } catch (e) {
      setSaveError((e as Error).message || "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  const toggleSeat = (s: SeatingType) =>
    setDraft((d) => ({
      ...d,
      seating_type: d.seating_type.includes(s) ? d.seating_type.filter((x) => x !== s) : [...d.seating_type, s],
    }));

  const shown: Accessibility = record ?? EMPTY_ACCESSIBILITY;
  const known = hasAnyInfo(shown);
  const noise = NOISE.find((n) => n.value === shown.noise_level);

  return (
    <section className="rounded-2xl border-2 border-navy/15 bg-white shadow-sm" aria-label="Sensory and accessibility info">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="access-body"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left"
      >
        <HeartHandshake className="h-6 w-6 shrink-0 text-navy" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold text-navy">Sensory &amp; Accessibility Info</span>
          <span className="block truncate text-sm text-navy/60">
            {!loaded ? "Loading…" : known ? summary(shown) : "No info yet. Help other families!"}
          </span>
        </span>
        <ChevronDown className={`h-6 w-6 shrink-0 text-navy transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div id="access-body" className="flex flex-col gap-4 border-t border-navy/10 px-4 pb-4 pt-3">
          {loadError && <SqlHelp message={loadError} sql={ACCESSIBILITY_SQL} />}

          {thanks && (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-gold-light p-3 text-sm font-bold text-navy">
              <Check className="h-5 w-5 shrink-0" aria-hidden />
              {thanks}
            </p>
          )}

          {!editing && !loadError && (
            <>
              {known ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-2">
                    {noise && (
                      <Pill>
                        <noise.Icon className="h-4 w-4" aria-hidden />
                        {noise.label} noise
                      </Pill>
                    )}
                    {shown.lighting_vibe && (
                      <Pill>
                        <Sun className="h-4 w-4" aria-hidden />
                        {LIGHTING.find((l) => l.value === shown.lighting_vibe)!.label} lighting
                      </Pill>
                    )}
                    {shown.wheelchair_accessible !== null && (
                      <Pill tone={shown.wheelchair_accessible ? "gold" : "navy"}>
                        <WheelchairIcon className="h-4 w-4" aria-hidden />
                        {shown.wheelchair_accessible ? "Wheelchair accessible" : "Not wheelchair accessible"}
                      </Pill>
                    )}
                    {shown.seating_type.map((s) => {
                      const { label, Icon } = SEATING[s];
                      return (
                        <Pill key={s}>
                          <Icon className="h-4 w-4" aria-hidden />
                          {label}
                        </Pill>
                      );
                    })}
                  </div>
                  {shown.restroom_notes && (
                    <p className="flex gap-2 text-sm text-navy">
                      <Bath className="mt-0.5 h-5 w-5 shrink-0 text-navy/60" aria-hidden />
                      <span>
                        <b>Restrooms:</b> {shown.restroom_notes}
                      </span>
                    </p>
                  )}
                  {shown.crowd_notes && (
                    <p className="flex gap-2 text-sm text-navy">
                      <Users className="mt-0.5 h-5 w-5 shrink-0 text-navy/60" aria-hidden />
                      <span>
                        <b>Crowds &amp; quiet spots:</b> {shown.crowd_notes}
                      </span>
                    </p>
                  )}
                  <p className="text-xs text-navy/50">
                    Shared by the community
                    {record?.updated_at ? `, updated ${new Date(record.updated_at).toLocaleDateString()}` : ""}.
                  </p>
                </div>
              ) : (
                loaded && (
                  <p className="text-sm text-navy/70">
                    Nobody has shared noise, seating, or access details for this spot yet. If you&apos;ve been, a quick
                    note helps the next family.
                  </p>
                )
              )}

              {needSignIn && <SignInPrompt message="Sign in to add accessibility notes." />}

              <button
                type="button"
                onClick={startEdit}
                disabled={!loaded}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy px-4 font-bold text-gold disabled:opacity-60"
              >
                <Pencil className="h-5 w-5" aria-hidden />
                Edit / Add Notes (+{POINTS.accessibility_note} pts)
              </button>
            </>
          )}

          {editing && (
            <form
              className="flex flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <p className="text-sm text-navy/70">
                Fill in what you know. Skip anything you&apos;re unsure about. Everyone sees one shared profile, so
                please keep it accurate.
              </p>

              <fieldset>
                <legend className="mb-2 text-sm font-bold text-navy">Noise level</legend>
                <div role="radiogroup" aria-label="Noise level" className="flex flex-wrap gap-2">
                  {NOISE.map(({ value, label, Icon }) => (
                    <Choice
                      key={value}
                      on={draft.noise_level === value}
                      onClick={() => setDraft((d) => ({ ...d, noise_level: d.noise_level === value ? null : value }))}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                      {label}
                    </Choice>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 text-sm font-bold text-navy">Seating</legend>
                <div role="group" aria-label="Seating" className="flex flex-wrap gap-2">
                  {SEATING_TYPES.map((s) => {
                    const { label, Icon } = SEATING[s];
                    return (
                      <Choice key={s} kind="check" on={draft.seating_type.includes(s)} onClick={() => toggleSeat(s)}>
                        <Icon className="h-4 w-4" aria-hidden />
                        {label}
                      </Choice>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 text-sm font-bold text-navy">Lighting</legend>
                <div role="radiogroup" aria-label="Lighting" className="flex flex-wrap gap-2">
                  {LIGHTING.map(({ value, label }) => (
                    <Choice
                      key={value}
                      on={draft.lighting_vibe === value}
                      onClick={() => setDraft((d) => ({ ...d, lighting_vibe: d.lighting_vibe === value ? null : value }))}
                    >
                      {label}
                    </Choice>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 text-sm font-bold text-navy">Wheelchair accessible?</legend>
                <div role="radiogroup" aria-label="Wheelchair accessible" className="flex flex-wrap gap-2">
                  {([true, false] as const).map((v) => (
                    <Choice
                      key={String(v)}
                      on={draft.wheelchair_accessible === v}
                      onClick={() =>
                        setDraft((d) => ({ ...d, wheelchair_accessible: d.wheelchair_accessible === v ? null : v }))
                      }
                    >
                      {v ? "Yes" : "No"}
                    </Choice>
                  ))}
                  <span className="self-center text-sm text-navy/60">Not sure? Leave blank.</span>
                </div>
              </fieldset>

              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                Restroom notes
                <textarea
                  rows={2}
                  maxLength={NOTE_MAX}
                  value={draft.restroom_notes}
                  onChange={(e) => setDraft((d) => ({ ...d, restroom_notes: e.target.value }))}
                  placeholder="Changing table, family restroom, roomy stalls…"
                  className="w-full rounded-xl border-2 border-navy/20 bg-white px-3 py-3 text-base font-normal text-navy placeholder:text-navy/40 focus:border-navy"
                />
              </label>

              <label className="flex flex-col gap-1 text-sm font-bold text-navy">
                Crowds &amp; quiet spots
                <textarea
                  rows={2}
                  maxLength={NOTE_MAX}
                  value={draft.crowd_notes}
                  onChange={(e) => setDraft((d) => ({ ...d, crowd_notes: e.target.value }))}
                  placeholder="Quiet corners, best off-peak times…"
                  className="w-full rounded-xl border-2 border-navy/20 bg-white px-3 py-3 text-base font-normal text-navy placeholder:text-navy/40 focus:border-navy"
                />
              </label>

              {saveError && <SqlHelp message={saveError} sql={ACCESSIBILITY_SQL} />}

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={saving || !hasAnyInfo(draft)}
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-navy px-4 font-bold text-gold disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />}
                  {saving ? "Saving…" : `Save (+${POINTS.accessibility_note} pts)`}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                  className="min-h-12 rounded-xl border-2 border-navy px-4 font-bold text-navy"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
