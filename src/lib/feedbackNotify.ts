import "server-only";

/**
 * Side channels for feedback that is already saved in Supabase: a Google Sheets webhook, then an email.
 * Neither may throw: failures are logged and the submission still counts.
 */

const SHEET_URL = "https://docs.google.com/spreadsheets/d/1xv9d_XF4V7g1gk1ikWhz5vStraPBzrM-cSYx0MmGIZo/edit";
const FROM = "Meavox <noreply@meavoxapp.com>";
const TO = "support@meavoxapp.com";

export interface FeedbackNotice {
  timestamp: string;
  /** Human label, e.g. "Bug / Something broken". */
  category: string;
  message: string;
  context: string;
  pageUrl: string;
  userEmail: string;
  userId: string;
  supabaseId: string;
  restaurantName: string;
}

/** Appends a row to the sheet and returns a link to it (the whole sheet if the row is unknown). */
async function logToSheet(n: FeedbackNotice): Promise<string> {
  const webhook = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  if (!webhook) return SHEET_URL;
  try {
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        timestamp: n.timestamp,
        category: n.category,
        status: "New",
        message: n.message,
        context: n.context,
        pageUrl: n.pageUrl,
        userEmail: n.userEmail,
        userId: n.userId,
        supabaseId: n.supabaseId,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data: { ok?: boolean; row?: unknown; rowUrl?: unknown; error?: unknown } = await res.json();
    if (data.ok === false) throw new Error(String(data.error ?? "webhook returned ok: false"));
    if (typeof data.rowUrl === "string" && data.rowUrl.startsWith("https://docs.google.com/spreadsheets/")) {
      return data.rowUrl;
    }
    if (typeof data.row === "number" && Number.isInteger(data.row) && data.row > 0) {
      return `${SHEET_URL}#range=A${data.row}`;
    }
  } catch (e) {
    console.error(`[feedback ${n.supabaseId}] Google Sheets webhook failed:`, e);
  }
  return SHEET_URL;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

async function sendEmail(n: FeedbackNotice, sheetLink: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error(`[feedback ${n.supabaseId}] RESEND_API_KEY is not set; no email sent.`);
    return;
  }
  const snippet = (n.restaurantName || n.message).replace(/\s+/g, " ").trim().slice(0, 60);
  const fields: [string, string][] = [
    ["Category", n.category],
    ["Message", n.message || "(no message)"],
    ["Context", n.context || "—"],
    ["Page", n.pageUrl || "—"],
    ["User email", n.userEmail || "—"],
    ["User ID", n.userId || "(not signed in)"],
    ["Supabase ID", n.supabaseId],
    ["Sent", n.timestamp],
  ];
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
<p><a href="${escapeHtml(sheetLink)}" style="display:inline-block;background:#0b1f3a;color:#ffffff;padding:12px 20px;border-radius:8px;font-weight:bold;text-decoration:none">Open in Google Sheet</a></p>
<table cellpadding="6" style="border-collapse:collapse">
${fields
  .map(
    ([k, v]) =>
      `<tr><th align="left" valign="top">${k}</th><td style="white-space:pre-wrap">${escapeHtml(v)}</td></tr>`,
  )
  .join("\n")}
</table></div>`;
  const text = `${fields.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nOpen in Google Sheet: ${sheetLink}`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [TO],
        subject: `[Meavox Feedback] ${n.category}${snippet ? ` — ${snippet}` : ""}`,
        html,
        text,
        ...(n.userEmail ? { reply_to: n.userEmail } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  } catch (e) {
    console.error(`[feedback ${n.supabaseId}] Resend email failed:`, e);
  }
}

export async function notifyFeedback(n: FeedbackNotice): Promise<void> {
  await sendEmail(n, await logToSheet(n));
}
