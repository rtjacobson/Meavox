import { searchPlace } from "@/lib/googlePlaces";
import { requireUser } from "@/lib/serverAuth";

/**
 * POST { query, lat?, lng? } -> { place: PlaceMatch | null }
 * Always 200 with `place: null` when Google isn't configured or finds nothing, so manual entry still works.
 */
export async function POST(request: Request) {
  if (!(await requireUser(request))) return Response.json({ error: "Please sign in." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const query = typeof body?.query === "string" ? body.query : "";
  if (!query.trim()) return Response.json({ place: null });
  const lat = typeof body?.lat === "number" ? body.lat : undefined;
  const lng = typeof body?.lng === "number" ? body.lng : undefined;
  const place = await searchPlace({ query, lat, lng });
  return Response.json({ place });
}
