import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { Parser } from "htmlparser2";

/** An error whose message is safe to show to the user. */
export class PageError extends Error {
  status: number;
  constructor(message: string, status = 422) {
    super(message);
    this.status = status;
  }
}

const SCREENSHOT_HINT =
  "Take a screenshot of the menu and use the Upload Photos tab instead.";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const MAX_HTML_BYTES = 3 * 1024 * 1024;
const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const TOTAL_TIMEOUT_MS = 15_000;
const MAX_TEXT_CHARS = 80_000;
const MIN_TEXT_CHARS = 120;

/* ---------- SSRF protection: never fetch internal/private addresses ---------- */

const blocked = new net.BlockList();
for (const [net4, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local + cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(net4, prefix, "ipv4");
}
for (const [net6, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96], // NAT64
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(net6, prefix, "ipv6");
}

function isBlockedIp(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return blocked.check(mapped[1], "ipv4");
  const family = net.isIP(ip);
  if (family === 4) return blocked.check(ip, "ipv4");
  if (family === 6) return blocked.check(ip, "ipv6");
  return true; // not an IP at all: refuse
}

class BlockedAddress extends Error {}

/**
 * DNS lookup that refuses private addresses. It runs at connect time, so a
 * hostname can't resolve to a public IP during validation and an internal one later.
 */
function safeLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (...args: unknown[]) => void,
) {
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return callback(err);
    const list = addrs as dns.LookupAddress[];
    if (list.length === 0 || list.some((a) => isBlockedIp(a.address))) {
      return callback(new BlockedAddress("blocked address"));
    }
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

/** Parse and vet a user-supplied URL. Throws PageError with a user-safe message. */
export function parseMenuUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new PageError("Enter a full web address, like https://example.com/menu.", 400);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PageError("Only http and https web addresses can be imported.", 400);
  }
  if (url.username || url.password) {
    throw new PageError("Web addresses with a username or password can't be imported.", 400);
  }
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  if (port !== "80" && port !== "443") {
    throw new PageError("That web address can't be imported.", 400);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && isBlockedIp(host)) {
    throw new PageError("That web address can't be imported.", 400);
  }
  return url;
}

/* ---------- Fetching ---------- */

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

function requestOnce(url: URL, deadline: number): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === "https:" ? https : http;
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new Error("timeout"));

    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5",
          "accept-language": "en-US,en;q=0.9",
          "accept-encoding": "gzip, deflate, br",
        },
        lookup: safeLookup as unknown as net.LookupFunction,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          return resolve({ status, headers: res.headers, body: Buffer.alloc(0) });
        }
        const isPdf = String(res.headers["content-type"] ?? "").toLowerCase().includes("application/pdf");
        const maxBytes = isPdf ? MAX_PDF_BYTES : MAX_HTML_BYTES;

        let stream: NodeJS.ReadableStream = res;
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
        else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
        else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());

        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) return req.destroy(new Error("too-large"));
          chunks.push(c);
        });
        stream.on("end", () => resolve({ status, headers: res.headers, body: Buffer.concat(chunks) }));
        stream.on("error", reject);
      },
    );
    const timer = setTimeout(() => req.destroy(new Error("timeout")), remaining);
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end();
  });
}

export type FetchedPage =
  | { kind: "html"; html: string }
  | { kind: "pdf"; data: Buffer };

export async function fetchMenuPage(input: string): Promise<FetchedPage> {
  let url = parseMenuUrl(input);
  const deadline = Date.now() + TOTAL_TIMEOUT_MS;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: RawResponse;
    try {
      res = await requestOnce(url, deadline);
    } catch (e) {
      if (e instanceof BlockedAddress || (e as { cause?: unknown })?.cause instanceof BlockedAddress) {
        throw new PageError("That web address can't be imported.", 400);
      }
      const msg = e instanceof Error ? e.message : "";
      if (msg === "too-large") {
        throw new PageError(`That page is too large to read. ${SCREENSHOT_HINT}`);
      }
      if (msg === "timeout") {
        throw new PageError(`That site took too long to respond. ${SCREENSHOT_HINT}`);
      }
      throw new PageError(`We couldn't reach that site. ${SCREENSHOT_HINT}`);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.location;
      if (!loc) throw new PageError(`That site redirected us somewhere we couldn't follow. ${SCREENSHOT_HINT}`);
      try {
        url = parseMenuUrl(new URL(loc, url).toString()); // re-vet every hop
      } catch (e) {
        if (e instanceof PageError) throw new PageError("That site redirected to an address we can't import.", 400);
        throw e;
      }
      continue;
    }

    if (res.status === 401 || res.status === 403 || res.status === 429) {
      throw new PageError(`That site blocks automatic reading (it returned ${res.status}). ${SCREENSHOT_HINT}`);
    }
    if (res.status < 200 || res.status >= 300) {
      throw new PageError(`That page couldn't be loaded (error ${res.status}). ${SCREENSHOT_HINT}`);
    }

    const type = String(res.headers["content-type"] ?? "").toLowerCase();
    if (type.includes("application/pdf")) return { kind: "pdf", data: res.body };
    if (type && !/(text\/html|application\/xhtml|text\/plain)/.test(type)) {
      throw new PageError(`That link isn't a web page or PDF menu. ${SCREENSHOT_HINT}`);
    }
    return { kind: "html", html: res.body.toString("utf8") };
  }
  throw new PageError(`That site redirected too many times. ${SCREENSHOT_HINT}`);
}

/* ---------- Text extraction ---------- */

const SKIP_TAGS = new Set(["script", "style", "nav", "footer", "noscript", "svg", "iframe", "template"]);
const BLOCK_TAGS = new Set([
  "p", "div", "li", "ul", "ol", "tr", "table", "section", "article", "main", "aside", "header",
  "h1", "h2", "h3", "h4", "h5", "h6", "dl", "dt", "dd", "br", "hr", "figure", "figcaption", "blockquote",
]);

/** Visible text of a page, minus script/style/nav/footer (and similar), plus title/site name for context. */
export function extractMenuText(html: string): string {
  let title = "";
  let siteName = "";
  let description = "";
  let inTitle = false;
  let skipDepth = 0;
  const out: string[] = [];

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (name === "title") inTitle = true;
        if (name === "meta") {
          const key = (attrs.property || attrs.name || "").toLowerCase();
          if (key === "og:site_name" && !siteName) siteName = attrs.content ?? "";
          if ((key === "description" || key === "og:description") && !description) description = attrs.content ?? "";
        }
        if (SKIP_TAGS.has(name)) skipDepth++;
        else if (!skipDepth && BLOCK_TAGS.has(name)) out.push("\n");
        else if (!skipDepth && (name === "td" || name === "th")) out.push("  ");
      },
      ontext(text) {
        if (inTitle) title += text;
        else if (!skipDepth) out.push(text);
      },
      onclosetag(name) {
        if (name === "title") inTitle = false;
        if (SKIP_TAGS.has(name)) skipDepth = Math.max(0, skipDepth - 1);
        else if (!skipDepth && BLOCK_TAGS.has(name)) out.push("\n");
      },
    },
    { decodeEntities: true },
  );
  parser.write(html);
  parser.end();

  const body = out
    .join("")
    .replace(/[ \t\u00a0]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");

  if (body.length < MIN_TEXT_CHARS) {
    throw new PageError(
      `We couldn't find readable menu text on that page. It may load its menu with JavaScript or inside an image. ${SCREENSHOT_HINT}`,
    );
  }

  const head = [
    title.trim() && `Page title: ${title.trim()}`,
    siteName.trim() && `Site name: ${siteName.trim()}`,
    description.trim() && `Page description: ${description.trim()}`,
  ]
    .filter(Boolean)
    .join("\n");

  return `${head}\n\n${body}`.slice(0, MAX_TEXT_CHARS);
}

/* ---------- Fallbacks for JS-heavy sites ---------- */

const MENU_TYPES = new Set(["Menu", "MenuSection", "MenuItem"]);

function typesOf(node: Record<string, unknown>): string[] {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
}

/**
 * Menu data from <script type="application/ld+json"> blocks (schema.org Menu / Restaurant with hasMenu),
 * serialized as compact JSON for Gemini. Returns null when there's nothing usable. Never throws.
 */
export function extractJsonLdMenu(html: string): string | null {
  try {
    const found: unknown[] = [];
    const walk = (node: unknown, depth: number) => {
      if (!node || typeof node !== "object" || depth > 12) return;
      if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
      const obj = node as Record<string, unknown>;
      const types = typesOf(obj);
      if (types.some((t) => MENU_TYPES.has(t)) || obj.hasMenu || obj.hasMenuSection || obj.hasMenuItem) {
        found.push(obj); // top-most menu node; its children are serialized with it
        return;
      }
      for (const v of Object.values(obj)) walk(v, depth + 1);
    };

    const re = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    for (const m of html.matchAll(re)) {
      try {
        walk(JSON.parse(m[1].trim()), 0);
      } catch {
        /* malformed block: skip it */
      }
    }
    if (found.length === 0) return null;
    const text = JSON.stringify(found, (k, v) => (k === "@context" ? undefined : v));
    if (!/"(MenuItem|hasMenuItem)"/.test(text) || text.length < MIN_TEXT_CHARS) return null;
    return `Structured menu data (schema.org JSON-LD):\n${text}`.slice(0, MAX_TEXT_CHARS);
  } catch {
    return null;
  }
}

const JINA_TIMEOUT_MS = 9_000;

/** Rendered-page Markdown from the Jina Reader service. Returns null on any failure. The URL must already be vetted. */
export async function fetchJinaText(url: string): Promise<string | null> {
  try {
    const res = await fetch(`https://r.jina.ai/${encodeURIComponent(url)}`, {
      headers: { accept: "text/plain" },
      signal: AbortSignal.timeout(JINA_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    return text.length >= MIN_TEXT_CHARS ? text.slice(0, MAX_TEXT_CHARS) : null;
  } catch {
    return null;
  }
}
