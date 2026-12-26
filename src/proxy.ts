import { NextResponse, type NextRequest } from "next/server";

/** Hosts that show the marketing page at "/". Every other host gets the web app. */
const MARKETING_HOSTS = new Set(["meavoxapp.com", "www.meavoxapp.com"]);

export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  if (!MARKETING_HOSTS.has(host)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/landing";
  return NextResponse.rewrite(url);
}

// Only "/" differs by host. API routes, assets, /privacy, /terms and app pages never reach the proxy.
export const config = { matcher: "/" };
