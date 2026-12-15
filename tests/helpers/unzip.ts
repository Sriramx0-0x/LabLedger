import { inflateRawSync } from "node:zlib";

/**
 * Reads the files back out of a ZIP (e.g. an .xlsx) via its central directory.
 * Test-only: assumes small, well-formed, deflate-compressed archives.
 */
export function unzip(buf: Buffer): Record<string, string> {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString();
    const lNameLen = buf.readUInt16LE(offset + 26);
    const data = buf.subarray(offset + 30 + lNameLen, offset + 30 + lNameLen + size);
    out[name] = inflateRawSync(data).toString();
    p += 46 + nameLen;
  }
  return out;
}

/** The first worksheet's XML from an xlsx download. */
export async function sheetXml(res: Response): Promise<string> {
  return unzip(Buffer.from(await res.arrayBuffer()))["xl/worksheets/sheet1.xml"] ?? "";
}
