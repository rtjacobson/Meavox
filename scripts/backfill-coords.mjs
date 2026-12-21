// Geocode restaurants that have an address but no latitude/longitude.
// Usage: node --env-file=.env.local scripts/backfill-coords.mjs
// Needs SUPABASE_SERVICE_ROLE_KEY (RLS blocks anon updates) plus NEXT_PUBLIC_SUPABASE_URL and GOOGLE_PLACES_API_KEY.
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: sr, GOOGLE_PLACES_API_KEY: gkey } = process.env;
if (!url || !sr || !gkey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY or GOOGLE_PLACES_API_KEY.");
  process.exit(1);
}
const db = createClient(url, sr, { auth: { persistSession: false } });

async function geocode(address) {
  const g = await fetch(
    `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${gkey}`,
  ).then((r) => r.json()).catch(() => null);
  const loc = g?.status === "OK" ? g.results?.[0]?.geometry?.location : null;
  if (loc) return { latitude: loc.lat, longitude: loc.lng };
  const p = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Goog-Api-Key": gkey, "X-Goog-FieldMask": "places.location" },
    body: JSON.stringify({ textQuery: address, pageSize: 1 }),
  }).then((r) => r.json()).catch(() => null);
  const l = p?.places?.[0]?.location;
  return l ? { latitude: l.latitude, longitude: l.longitude } : null;
}

const { data, error } = await db
  .from("restaurants")
  .select("id, name, address")
  .not("address", "is", null)
  .or("latitude.is.null,longitude.is.null");
if (error) throw error;
console.log(`${data.length} restaurant(s) to backfill`);
for (const r of data) {
  if (!r.address.trim()) continue;
  const c = await geocode(r.address);
  if (!c) { console.log(`✗ ${r.name}: no match for "${r.address}"`); continue; }
  const { error: e } = await db.from("restaurants").update(c).eq("id", r.id);
  console.log(e ? `✗ ${r.name}: ${e.message}` : `✓ ${r.name}: ${c.latitude}, ${c.longitude}`);
}
