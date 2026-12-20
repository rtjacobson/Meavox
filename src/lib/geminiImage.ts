import "server-only";
import { literalFoodImagePrompt } from "./imagePrompt";

/**
 * Image-capable Gemini models, tried in order (a busy/retired one falls through).
 * Set GEMINI_IMAGE_MODEL to pin one. Google renames these often — if you see
 * "model not available", list models for your key and update this.
 */
const MODELS = process.env.GEMINI_IMAGE_MODEL
  ? [process.env.GEMINI_IMAGE_MODEL]
  : ["gemini-3.1-flash-image", "gemini-3.1-flash-lite-image", "gemini-2.5-flash-image"];
const TIMEOUT_MS = 40_000;

/** An error whose message is safe to show to the user. */
export class ImageError extends Error {
  status: number;
  retryable: boolean;
  constructor(message: string, status = 502, retryable = false) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

export interface GeneratedImage {
  mimeType: string;
  data: Buffer;
}

function httpError(status: number, model: string, body: unknown): ImageError {
  const msg = String((body as { error?: { message?: string } })?.error?.message ?? "");
  if (status === 429 && /limit:\s*0\b/.test(msg)) {
    return new ImageError(
      "Google's free tier doesn't include image generation (quota is 0). Turn on billing for the Gemini API key's project in Google AI Studio, then try again.",
      402,
    );
  }
  if (status === 429) {
    return new ImageError("The AI service is busy or its rate limit was reached. Wait a minute and try again.", 429, true);
  }
  if (status === 401 || status === 403) {
    return new ImageError("The AI service rejected the API key (or image generation isn't enabled for it). Check AI_API_KEY.", 502);
  }
  if (status === 404) {
    return new ImageError(`The image model "${model}" isn't available to this key.`, 502, true);
  }
  if (status >= 500) return new ImageError("The AI service is busy right now. Please try again.", 503, true);
  return new ImageError("The AI service couldn't generate that image.", 502, true);
}

async function attempt(model: string, apiKey: string, prompt: string): Promise<GeneratedImage> {
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["IMAGE"] },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new ImageError(
      timedOut ? "Image generation took too long." : "Couldn't reach the AI service.",
      timedOut ? 504 : 502,
      true,
    );
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw httpError(res.status, model, payload);

  type Part = { inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
  const parts: Part[] = payload?.candidates?.[0]?.content?.parts ?? [];
  for (const p of parts) {
    const d = p.inlineData ?? p.inline_data;
    const mime = (p.inlineData?.mimeType ?? p.inline_data?.mime_type) || "image/png";
    if (d?.data) return { mimeType: mime, data: Buffer.from(d.data, "base64") };
  }
  throw new ImageError("The AI declined to draw this item. Try again later.", 422, true);
}

/** Generate one literal food photo for a menu item. */
export async function generateFoodImage(
  apiKey: string,
  name: string,
  description: string,
): Promise<GeneratedImage> {
  const prompt = literalFoodImagePrompt(name, description || "a single serving as described by its name");
  let last: ImageError | undefined;
  for (const model of MODELS) {
    try {
      return await attempt(model, apiKey, prompt);
    } catch (e) {
      if (!(e instanceof ImageError)) throw e;
      last = e;
      if (!e.retryable || e.status === 429) throw e; // rate limit: another model won't help
      console.warn(`generate-item-image: ${model} failed (${e.status}), trying next model if any`);
    }
  }
  throw last ?? new ImageError("Couldn't generate the image.");
}
