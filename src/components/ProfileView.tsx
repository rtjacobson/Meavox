"use client";

import { useEffect, useState } from "react";
import { Award, Camera, ChefHat, History, Loader2, LogOut, Pencil, Trophy, Utensils, type LucideIcon } from "lucide-react";
import SqlHelp from "./SqlHelp";
import PendingClaimsLink from "./PendingClaimsLink";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { MIGRATION_SQL } from "@/lib/setupSql";
import type { PointsAction } from "@/lib/points";

interface Profile {
  display_name: string | null;
  city: string | null;
  state: string | null;
  country: string;
}
interface Entry {
  user_id: string;
  display_name: string;
  city: string | null;
  state: string | null;
  total_points: number;
}

const BADGES: { name: string; blurb: string; action: PointsAction; need: number; Icon: LucideIcon }[] = [
  { name: "First Plate", blurb: "Add your first menu", action: "menu_import", need: 1, Icon: Utensils },
  { name: "Menu Master", blurb: "Add 5 menus", action: "menu_import", need: 5, Icon: ChefHat },
  { name: "First Snapshot", blurb: "Share your first real photo", action: "real_photo", need: 1, Icon: Camera },
  { name: "Picture Worth 1,000 Words", blurb: "Share 5 real photos", action: "real_photo", need: 5, Icon: Camera },
  { name: "Sharp Eye", blurb: "Fix 5 items", action: "item_edit", need: 5, Icon: Pencil },
  { name: "Access Ally", blurb: "Add an accessibility note", action: "accessibility_note", need: 1, Icon: Award },
];

const ACTION_LABEL: Record<PointsAction, string> = {
  menu_import: "Imported a menu",
  real_photo: "Uploaded a real photo",
  item_edit: "Fixed a menu item",
  accessibility_note: "Added accessibility notes",
};
const HISTORY_PAGE = 20;
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const field = "mt-1 min-h-12 w-full rounded-xl border-2 border-navy/20 bg-white px-3 text-lg font-normal text-navy";

export default function ProfileView() {
  const { user, signOut, setDisplayName } = useAuth();
  const uid = user!.id;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ledger, setLedger] = useState<{ action: PointsAction; points: number; created_at: string }[]>([]);
  const [historyShown, setHistoryShown] = useState(HISTORY_PAGE);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [scope, setScope] = useState<"local" | "all">("all");
  const [board, setBoard] = useState<Entry[] | null>(null);

  const email = user?.email;

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    let cancelled = false;
    (async () => {
      const first = await db.from("profiles").select("*").eq("id", uid).maybeSingle();
      if (cancelled) return;
      if (first.error) return setError(first.error.message);
      let prof = first.data;
      if (!prof) {
        // Signed up before the profile trigger existed: create the row now.
        const ins = await db
          .from("profiles")
          .insert({ id: uid, display_name: email?.split("@")[0] ?? "Diner" })
          .select("*")
          .single();
        if (cancelled) return;
        if (ins.error) return setError(ins.error.message);
        prof = ins.data;
      }
      const led = await db.from("points_ledger").select("action,points,created_at").eq("user_id", uid).order("created_at", { ascending: false });
      if (cancelled) return;
      if (led.error) return setError(led.error.message);
      setProfile(prof as Profile);
      setName(prof.display_name ?? "");
      setCity(prof.city ?? "");
      setStateCode(prof.state ?? "");
      setLedger((led.data ?? []) as { action: PointsAction; points: number; created_at: string }[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [uid, email]);

  const savedCity = profile?.city ?? "";
  const savedState = profile?.state ?? "";
  const needsCity = scope === "local" && !savedCity;

  useEffect(() => {
    if (!supabase || !profile || needsCity) return;
    let cancelled = false;
    supabase
      .rpc("leaderboard", {
        p_city: scope === "local" ? savedCity : null,
        p_state: scope === "local" && savedState ? savedState : null,
        p_limit: 20,
      })
      .then(({ data, error: e }) => {
        if (cancelled) return;
        if (e) setError(e.message);
        else setBoard(((data ?? []) as Entry[]).map((r) => ({ ...r, total_points: Number(r.total_points) })));
      });
    return () => {
      cancelled = true;
    };
  }, [scope, savedCity, savedState, profile, needsCity, ledger.length]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    const patch = {
      display_name: name.trim() || null,
      city: city.trim() || null,
      state: stateCode.trim().toUpperCase() || null,
    };
    const { error: err } = await supabase.from("profiles").update(patch).eq("id", uid);
    setSaving(false);
    if (err) return setError(err.message);
    setProfile((p) => (p ? { ...p, ...patch } : p));
    setDisplayName(patch.display_name);
    setSaved(true);
  }

  if (error && !profile) return <SqlHelp message={error} sql={MIGRATION_SQL} />;
  if (!profile) {
    return (
      <div className="flex items-center justify-center gap-3 py-20 text-lg font-semibold text-navy/70">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        Loading your profile…
      </div>
    );
  }

  const total = ledger.reduce((n, r) => n + r.points, 0);
  const count = (a: PointsAction) => ledger.filter((r) => r.action === a).length;

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-3xl bg-navy p-5 text-white shadow-lg">
        <p className="text-sm font-semibold text-white/70">{profile.display_name || "Your points"}</p>
        <p className="mt-1 text-5xl font-extrabold text-gold">
          {total.toLocaleString()} <span className="text-xl">pts</span>
        </p>
        <p className="mt-2 text-sm text-white/70">
          +100 per menu · +25 per real photo · +10 per item fix or accessibility note
        </p>
      </section>

      <PendingClaimsLink variant="card" />

      <section aria-labelledby="badges-h">
        <h2 id="badges-h" className="text-lg font-extrabold text-navy">Your badges</h2>
        <ul className="mt-2 grid grid-cols-2 gap-3">
          {BADGES.map(({ name: bn, blurb, action, need, Icon }) => {
            const have = count(action);
            const earned = have >= need;
            return (
              <li
                key={bn}
                className={`rounded-2xl p-3 ${earned ? "bg-gold text-navy shadow" : "bg-navy/5 text-navy/70"}`}
              >
                <Icon className="h-6 w-6" aria-hidden />
                <p className="mt-1 text-base font-extrabold leading-tight">{bn}</p>
                <p className="text-xs">{earned ? "Earned!" : `${blurb} (${Math.min(have, need)}/${need})`}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="board-h">
        <div className="flex items-center justify-between gap-3">
          <h2 id="board-h" className="flex items-center gap-2 text-lg font-extrabold text-navy">
            <Trophy className="h-5 w-5" aria-hidden /> Top Contributors
          </h2>
          <div role="group" aria-label="Leaderboard range" className="grid grid-cols-2 gap-1 rounded-xl bg-navy/10 p-1">
            {(
              [
                ["local", "Local"],
                ["all", "All-Time"],
              ] as const
            ).map(([s, label]) => (
              <button
                key={s}
                type="button"
                aria-pressed={scope === s}
                onClick={() => {
                  setBoard(null);
                  setScope(s);
                }}
                className={`min-h-10 rounded-lg px-3 text-sm font-bold ${scope === s ? "bg-navy text-gold" : "text-navy"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {needsCity ? (
          <p className="mt-3 rounded-xl bg-navy/5 p-3 text-sm text-navy/80">
            Add your city below to see contributors near you.
          </p>
        ) : board === null ? (
          <p className="mt-3 text-sm text-navy/70">Loading…</p>
        ) : board.length === 0 ? (
          <p className="mt-3 rounded-xl bg-navy/5 p-3 text-sm text-navy/80">
            No points here yet. {scope === "local" ? `Be the first in ${savedCity}!` : "Be the first!"}
          </p>
        ) : (
          <>
            {scope === "local" && <p className="mt-2 text-sm text-navy/70">Points earned in {savedCity}.</p>}
            <ol className="mt-3 flex flex-col gap-2">
              {board.map((r, i) => (
                <li
                  key={r.user_id}
                  className={`flex items-center gap-3 rounded-2xl p-3 ${r.user_id === uid ? "bg-gold-light ring-2 ring-gold" : "bg-navy/5"}`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-base font-extrabold text-gold">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-navy">
                      {r.display_name}
                      {r.user_id === uid && " (you)"}
                    </span>
                    {(r.city || r.state) && (
                      <span className="block truncate text-xs text-navy/70">{[r.city, r.state].filter(Boolean).join(", ")}</span>
                    )}
                  </span>
                  <span className="font-extrabold text-navy">{r.total_points.toLocaleString()}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section aria-labelledby="history-h">
        <h2 id="history-h" className="flex items-center gap-2 text-lg font-extrabold text-navy">
          <History className="h-5 w-5" aria-hidden /> Points History
        </h2>
        {ledger.length === 0 ? (
          <p className="mt-3 rounded-xl bg-navy/5 p-3 text-sm text-navy/80">
            No points yet. Import a menu, add a photo, or share accessibility notes to get started.
          </p>
        ) : (
          <>
            <ul className="mt-3 flex flex-col gap-2">
              {ledger.slice(0, historyShown).map((r, i) => (
                <li key={`${r.created_at}-${i}`} className="flex items-center gap-3 rounded-2xl bg-navy/5 p-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-navy">{ACTION_LABEL[r.action] ?? r.action}</span>
                    <span className="block text-xs text-navy/70">{shortDate(r.created_at)}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-gold px-3 py-1 text-sm font-extrabold text-navy">
                    +{r.points} pts
                  </span>
                </li>
              ))}
            </ul>
            {ledger.length > historyShown && (
              <button
                type="button"
                onClick={() => setHistoryShown((n) => n + HISTORY_PAGE)}
                className="mt-2 min-h-12 w-full rounded-xl text-sm font-bold text-navy/70 underline"
              >
                Show more ({ledger.length - historyShown} older)
              </button>
            )}
          </>
        )}
      </section>

      <form onSubmit={save} className="flex flex-col gap-3 rounded-2xl border-2 border-navy/15 p-4">
        <h2 className="text-lg font-extrabold text-navy">Your details</h2>
        <label className="text-sm font-bold text-navy">
          Display name
          <input className={field} value={name} aria-describedby="name-hint" onChange={(e) => { setName(e.target.value); setSaved(false); }} />
        </label>
        <p id="name-hint" className="-mt-2 text-xs text-navy/70">
          Shown as your first name and last initial on the leaderboard and on menus you add or edit.
        </p>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <label className="text-sm font-bold text-navy">
            City
            <input className={field} value={city} onChange={(e) => { setCity(e.target.value); setSaved(false); }} autoComplete="address-level2" />
          </label>
          <label className="text-sm font-bold text-navy">
            State
            <input className={field} value={stateCode} maxLength={3} onChange={(e) => { setStateCode(e.target.value); setSaved(false); }} autoComplete="address-level1" placeholder="TX" />
          </label>
        </div>
        <p className="text-xs text-navy/70">Your city decides which local board your future points count toward. Your email is never shown.</p>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-950">{error}</p>}
        {saved && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm font-bold text-green-900">Saved.</p>}
        <button
          type="submit"
          disabled={saving}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-navy text-lg font-extrabold text-gold disabled:opacity-60"
        >
          {saving && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
          Save details
        </button>
      </form>

      <button
        type="button"
        onClick={signOut}
        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-navy/30 font-bold text-navy"
      >
        <LogOut className="h-5 w-5" aria-hidden />
        Sign out
      </button>
    </div>
  );
}
