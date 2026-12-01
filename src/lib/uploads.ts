import "server-only";
/**
 * Upload validation. Two rules:
 *
 *  1. Never read more than we're willing to accept. `req.formData()` reads the
 *     WHOLE body into memory first, so a 2 GB request would be read before any
 *     size check. readFormLimited() refuses on Content-Length, then counts bytes
 *     as they stream in and stops the moment the limit is passed (a client can
 *     lie about Content-Length or leave it out).
 *
 *  2. Don't trust that a file is what it says. A "photo" is decoded for real
 *     (with a pixel limit against decompression bombs) and RE-ENCODED: what we
 *     store is a fresh JPEG we made ourselves, so hidden payloads (a JPEG that is
 *     also HTML, junk after the image) and metadata (GPS location, phone model)
 *     are gone.
 */
import sharp from "sharp";

export class UploadError extends Error {
  constructor(
    readonly status: 400 | 413 | 415,
    message: string,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

/** Read a multipart body, refusing anything over maxBytes without buffering it all first. */
export async function readFormLimited(req: Request, maxBytes: number): Promise<FormData> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("multipart/form-data")) throw new UploadError(415, "Send the file as a form upload");
  const declared = Number(req.headers.get("content-length") ?? "NaN");
  if (Number.isFinite(declared) && declared > maxBytes) throw new UploadError(413, "That file is too large");
  if (!req.body) throw new UploadError(400, "Nothing was uploaded");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel(); // stop reading; the rest is never pulled into memory
      throw new UploadError(413, "That file is too large");
    }
    chunks.push(value);
  }
  return new Response(new Blob(chunks as BlobPart[]), { headers: { "content-type": type } }).formData();
}

/** Biggest photo we decode: 40 megapixels (a 108 MP phone shot is still refused, a normal one isn't). */
export const MAX_PIXELS = 40_000_000;

/**
 * Prove the bytes are a real JPEG photo and return a clean copy:
 * decoded, auto-rotated by its EXIF orientation, metadata stripped, re-encoded.
 */
export async function cleanJpeg(input: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  if (!(input[0] === 0xff && input[1] === 0xd8)) throw new UploadError(415, "Use the in-app camera.");
  try {
    const img = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const meta = await img.metadata();
    if (meta.format !== "jpeg") throw new UploadError(415, "Use the in-app camera.");
    if (!meta.width || !meta.height) throw new UploadError(400, "That photo couldn't be read. Retake it.");
    // .rotate() applies the EXIF orientation; sharp drops all metadata unless told to keep it.
    const { data, info } = await img.rotate().jpeg({ quality: 90, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (e) {
    if (e instanceof UploadError) throw e;
    // corrupt data, truncated file, too many pixels, ...
    throw new UploadError(400, "That photo couldn't be read. Retake it.");
  }
}

/** A CSV must be text: refuse binary (NUL bytes) and enormous files by rows, not just bytes. */
export function checkCsvText(text: string, maxRows: number) {
  if (text.includes("\u0000")) throw new UploadError(415, "That isn't a CSV text file");
  const rows = text.split("\n").length;
  if (rows > maxRows) throw new UploadError(413, `Too many rows (max ${maxRows})`);
}
