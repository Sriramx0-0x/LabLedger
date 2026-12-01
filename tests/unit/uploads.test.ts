import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { checkCsvText, cleanJpeg, readFormLimited, UploadError } = await import("@/lib/uploads");

const photo = (w = 320, h = 240) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#8ab" } })
    .jpeg()
    // pretend a phone wrote its location into the photo
    .withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 18/1 0/1" }, IFD0: { Make: "PhoneCo", Model: "X1" } })
    .toBuffer();

describe("cleanJpeg (photos are decoded and re-encoded, never stored as sent)", () => {
  it("keeps a real photo, and strips its metadata (GPS, phone model)", async () => {
    const input = await photo();
    expect((await sharp(input).metadata()).exif).toBeDefined(); // the test photo really has EXIF
    const { data, width, height } = await cleanJpeg(input);
    expect([width, height]).toEqual([320, 240]);
    const meta = await sharp(data).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(data.includes("PhoneCo")).toBe(false);
  });

  it("a JPEG with HTML hidden after it (polyglot): the hidden part does not survive", async () => {
    const evil = Buffer.concat([await photo(), Buffer.from("<script>alert(1)</script>")]);
    const { data } = await cleanJpeg(evil);
    expect(data.includes("<script>")).toBe(false);
  });

  it("refuses something that only STARTS like a JPEG", async () => {
    const fake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("not really an image")]);
    await expect(cleanJpeg(fake)).rejects.toMatchObject({ status: 400 });
  });

  it("refuses other formats (a PNG renamed .jpg)", async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } })
      .png()
      .toBuffer();
    await expect(cleanJpeg(png)).rejects.toMatchObject({ status: 415 });
  });

  it("refuses a decompression bomb (more pixels than we'll decode)", async () => {
    const huge = await sharp({ create: { width: 8000, height: 5100, channels: 3, background: "#fff" } })
      .jpeg({ quality: 1 })
      .toBuffer(); // small file, ~41 megapixels when decoded
    await expect(cleanJpeg(huge)).rejects.toBeInstanceOf(UploadError);
  }, 20_000);
});

describe("readFormLimited (stop reading at the limit)", () => {
  const form = (bytes: number) => {
    const fd = new FormData();
    fd.set("image", new Blob([new Uint8Array(bytes)]), "a.jpg");
    return fd;
  };

  it("reads a normal upload", async () => {
    const req = new Request("https://x/api", { method: "POST", body: form(1000) });
    const fd = await readFormLimited(req, 10_000);
    expect((fd.get("image") as Blob).size).toBe(1000);
  });

  it("refuses when Content-Length says it's too big, before reading anything", async () => {
    const req = new Request("https://x/api", {
      method: "POST",
      body: "x",
      headers: { "content-type": "multipart/form-data; boundary=b", "content-length": "999999999" },
    });
    await expect(readFormLimited(req, 10_000)).rejects.toMatchObject({ status: 413 });
  });

  it("refuses a body that streams past the limit even with NO Content-Length (a client can leave it out)", async () => {
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += 1024;
        c.enqueue(new Uint8Array(1024)); // would go on forever
      },
    });
    const req = new Request("https://x/api", {
      method: "POST",
      body: stream,
      headers: { "content-type": "multipart/form-data; boundary=b" },
      duplex: "half",
    } as RequestInit);
    await expect(readFormLimited(req, 10_000)).rejects.toMatchObject({ status: 413 });
    expect(sent).toBeLessThan(20_000); // stopped near the limit, didn't read "forever"
  });

  it("refuses non-form bodies", async () => {
    const req = new Request("https://x/api", { method: "POST", body: "{}", headers: { "content-type": "application/json" } });
    await expect(readFormLimited(req, 10_000)).rejects.toMatchObject({ status: 415 });
  });
});

describe("checkCsvText", () => {
  it("accepts a normal CSV", () => {
    expect(() => checkCsvText("USN,Lab 1 Record\n1LL26CS001,4\n", 100)).not.toThrow();
  });
  it("refuses binary data and absurd row counts", () => {
    expect(() => checkCsvText("USN\u0000\u0001", 100)).toThrow(UploadError);
    expect(() => checkCsvText("a\n".repeat(200), 100)).toThrow(/Too many rows/);
  });
});
