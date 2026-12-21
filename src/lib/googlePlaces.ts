import "server-only";

/** What we keep from a Places result. Pro-tier fields only: no phone, hours, ratings, reviews or photos. */
export interface PlaceMatch {
  placeId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  mapsUrl: string | null;
}

const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";
// Strict field mask: keeps every request at the Pro SKU. Do not add phone, hours, ratings, reviews or photos.
const FIELD_MASK = "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri";
const BIAS_RADIUS_METERS = 5000; // ~5 km

function apiKey(): string | null {
  const k = process.env.GOOGLE_PLACES_API_KEY?.trim();
  return k && !/^your_.*_here$/.test(k) ? k : null;
}

interface RawPlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  googleMapsUri?: string;
}

const validCoords = (lat?: number, lng?: number): lat is number =>
  typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * Find the best matching place for a restaurant name, biased toward (lat, lng) when given.
 * Returns null when the key is missing, nothing matches, or the request fails, so manual entry keeps working.
 */
export async function searchPlace(args: { query: string; lat?: number; lng?: number }): Promise<PlaceMatch | null> {
  const key = apiKey();
  const query = args.query.trim().slice(0, 200);
  if (!key || !query) return null;

  const body: Record<string, unknown> = { textQuery: query, pageSize: 1 };
  if (validCoords(args.lat, args.lng)) {
    body.locationBias = {
      circle: { center: { latitude: args.lat, longitude: args.lng }, radius: BIAS_RADIUS_METERS },
    };
  }

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("places lookup failed with status", res.status);
      return null;
    }
    const json = (await res.json()) as { places?: RawPlace[] };
    const p = json.places?.[0];
    if (!p?.id || !p.formattedAddress) return null;
    const { latitude, longitude } = p.location ?? {};
    if (typeof latitude !== "number" || typeof longitude !== "number") return null;
    return {
      placeId: p.id,
      name: p.displayName?.text ?? query,
      address: p.formattedAddress,
      latitude,
      longitude,
      mapsUrl: p.googleMapsUri ?? null,
    };
  } catch (e) {
    console.error("places lookup failed:", e instanceof Error ? e.name : "unknown error");
    return null;
  }
}

/**
 * Coordinates for a typed/pasted street address. Tries the Geocoding API first, then falls back to a
 * Places text search on the address (so it works even if only the Places API is enabled on the key).
 * Returns null when the key is missing, nothing matches, or a request fails.
 */
export async function geocodeAddress(address: string): Promise<{ latitude: number; longitude: number } | null> {
  const key = apiKey();
  const q = address.trim().slice(0, 300);
  if (!key || !q) return null;
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&key=${key}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { status?: string; results?: { geometry?: { location?: { lat?: number; lng?: number } } }[] };
      const loc = json.results?.[0]?.geometry?.location;
      if (json.status === "OK" && validCoords(loc?.lat, loc?.lng)) return { latitude: loc!.lat!, longitude: loc!.lng! };
    }
  } catch {
    // fall through to Places
  }
  const p = await searchPlace({ query: q });
  return p ? { latitude: p.latitude, longitude: p.longitude } : null;
}
