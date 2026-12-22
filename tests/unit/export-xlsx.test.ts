import { writeFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { unzip } from "../helpers/unzip";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/audit", () => ({ audit: async () => {} }));
vi.mock("@/lib/authz", () => ({
  teacherSubjectBatch: vi.fn(async () => ({
    session: { userId: "t" },
    subject: { code: "BCS103", maxMark: 5 },
    batch: { number: 1, section: { stream: "CSE", name: "A" } },
  })),
  authzResponse: vi.fn(),
}));
vi.mock("@/lib/college", () => ({ STREAM_LABEL: { CSE: "CSE" } }));
vi.mock("@/lib/batch", () => ({
  ledgerFor: vi.fn(async () => ({
    labs: [{ labNumber: 1 }, { labNumber: 2 }],
    rows: [
      {
        usn: "1LL26CS001",
        name: "Asha <Rao> & co",
        cells: { 1: { testMark: 4, recordMark: 5, portalMark1: 3.5, portalMark2: 4 }, 2: { testMark: 2 } },
        summary: { attendance: { pct: 100 }, average: 3.7 },
      },
      { usn: "1LL26CS002", name: '=HYPERLINK("x")', cells: {}, summary: { attendance: { pct: 0 }, average: null } },
    ],
  })),
}));

describe("GET /api/export (xlsx)", () => {
  it("writes 4 columns per lab with bold block borders and safe text", async () => {
    const { GET } = await import("@/app/api/export/route");
    const res = await GET(new NextRequest("http://x/api/export?subject=cm0000000000000000000000a&batch=cm0000000000000000000000b"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain(".xlsx");
    const buf = Buffer.from(await res.arrayBuffer());
    if (process.env.XLSX_OUT) writeFileSync(process.env.XLSX_OUT, buf);

    const files = unzip(buf);
    const sheet = files["xl/worksheets/sheet1.xml"] ?? "";
    for (const h of ["Lab 1", "Lab 2", "Theory / Written Test", "Lab Record", "CodeChef Execution", "CodeChef Assessment"]) {
      expect(sheet).toContain(h);
    }
    expect(sheet).toContain('<mergeCell ref="C1:F1"/>'); // Lab 1 spans its 4 columns
    expect(sheet).toContain('<mergeCell ref="G1:J1"/>');
    expect(sheet).toContain("Asha &lt;Rao&gt; &amp; co"); // XML-escaped
    expect(sheet).not.toContain("<f>"); // never a formula
    expect(files["xl/styles.xml"]).toContain('style="medium"');
  });
});
