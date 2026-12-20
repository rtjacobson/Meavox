/**
 * Client-side image validation + compression, run before anything reaches Supabase Storage or the
 * menu parser. Canvas only, no extra packages.
 */

/** Longest side, in px, per use. Menus keep more resolution so small print stays legible for OCR. */
export const MAX_SIDE = { dish: 1400, menu: 2000 } as const;
export type ImageKind = keyof typeof MAX_SIDE;

const QUALITY = { dish: 0.78, menu: 0.82 } as const;
/** Reject anything bigger than this before we even try to decode it. */
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;
/** Dish photos that are still larger than this after the first pass get one more, smaller pass. */
const DISH_TARGET_BYTES = 300 * 1024;

export class ImageError extends Error {}

/** Throws an ImageError with a user-friendly message if the file can't be used as a photo. */
export function validateImageFile(file: File): void {
  if (!file.type.startsWith("image/")) {
    throw new ImageError("That file isn't a photo. Choose a JPG, PNG, WebP, or similar image.");
  }
  if (file.size > MAX_INPUT_BYTES) {
    const mb = Math.round(MAX_INPUT_BYTES / 1024 / 1024);
    throw new ImageError(`That photo is too large (over ${mb} MB). Try a smaller one.`);
  }
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    // Try WebP first; browsers without WebP encoding silently return PNG, which we reject below.
    canvas.toBlob(
      (webp) => {
        if (webp && webp.type === "image/webp") return resolve(webp);
        canvas.toBlob(resolve, "image/jpeg", quality);
      },
      "image/webp",
      quality,
    );
  });
}

async function render(bitmap: ImageBitmap, maxSide: number, quality: number): Promise<Blob | null> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // Flatten transparency onto white so JPEG fallback doesn't turn it black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return encode(canvas, quality);
}

/**
 * Validate, then resize (keeping aspect ratio) and re-encode as WebP, falling back to JPEG.
 * "dish": max 1400px, q0.78, aiming for roughly 150-300 KB. "menu": max 2000px so text stays sharp.
 * If the browser can't decode the file (e.g. HEIC outside Safari) the original is returned,
 * unless that would be absurdly large, in which case a friendly ImageError is thrown.
 * Never returns something bigger than the input.
 */
export async function compressImage(file: File, kind: ImageKind = "dish"): Promise<Blob> {
  validateImageFile(file);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    if (file.size > 10 * 1024 * 1024) {
      throw new ImageError("Couldn't process that photo. Try a JPG or PNG under 10 MB.");
    }
    return file;
  }
  try {
    let out = await render(bitmap, MAX_SIDE[kind], QUALITY[kind]);
    if (out && kind === "dish" && out.size > DISH_TARGET_BYTES) {
      const retry = await render(bitmap, MAX_SIDE.dish, 0.65);
      if (retry && retry.size < out.size) out = retry;
    }
    // Already small and well-compressed: keep the original rather than inflate it.
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}
