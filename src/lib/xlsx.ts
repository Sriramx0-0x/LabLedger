import "server-only";
import { crc32, deflateRawSync } from "node:zlib";

/**
 * A minimal .xlsx writer: one sheet with styled cells, merges, column widths and
 * frozen panes. An .xlsx is a ZIP of a few XML files (Office Open XML), so this
 * builds the XML and zips it with Node's built-in zlib (no dependency).
 *
 * Text cells are written as inline strings, never formulas, so a name like
 * "=HYPERLINK(...)" shows as text in Excel (no formula injection).
 */

type Edge = "thin" | "medium";
export type CellStyle = {
  bold?: boolean;
  fill?: string; // hex RGB, e.g. "EDEDED"
  align?: "left" | "center";
  wrap?: boolean;
  numFmt?: string; // e.g. "0.00"
  border?: { left?: Edge; right?: Edge; top?: Edge; bottom?: Edge };
};
export type Cell = { v: string | number | null; s?: CellStyle };
export type Sheet = {
  name: string;
  rows: Cell[][];
  colWidths: number[]; // in characters
  rowHeights?: Record<number, number>; // 0-based row → points
  merges?: [r1: number, c1: number, r2: number, c2: number][]; // 0-based, inclusive
  freeze?: { rows: number; cols: number };
};

// Strip characters XML 1.0 forbids, then escape the five special ones.
const xml = (s: string) =>
  s
    // biome-ignore lint/suspicious/noControlCharactersInRegex: removing control chars is the point (they make the XML invalid)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function colName(c: number): string {
  let s = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
const ref = (r: number, c: number) => `${colName(c)}${r + 1}`;

/** Dedupes styles into the fonts/fills/borders/numFmts/cellXfs tables styles.xml needs. */
class Styles {
  private fonts = ['<font><sz val="11"/><name val="Calibri"/></font>', '<font><b/><sz val="11"/><name val="Calibri"/></font>'];
  private fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  private borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  private numFmts: string[] = [];
  private xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private keys = new Map<string, number>([["{}", 0]]);

  private add(list: string[], item: string): number {
    const i = list.indexOf(item);
    return i >= 0 ? i : list.push(item) - 1;
  }

  id(s?: CellStyle): number {
    const key = JSON.stringify(s ?? {});
    const hit = this.keys.get(key);
    if (hit !== undefined) return hit;
    const st = s ?? {};
    const fontId = st.bold ? 1 : 0;
    const fillId = st.fill
      ? this.add(
          this.fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="FF${st.fill}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0;
    const b = st.border ?? {};
    const edge = (tag: string, e?: Edge) => (e ? `<${tag} style="${e}"><color rgb="FF000000"/></${tag}>` : `<${tag}/>`);
    const borderId = this.add(
      this.borders,
      `<border>${edge("left", b.left)}${edge("right", b.right)}${edge("top", b.top)}${edge("bottom", b.bottom)}<diagonal/></border>`,
    );
    const numFmtId = st.numFmt ? 164 + this.add(this.numFmts, st.numFmt) : 0;
    const align =
      st.align || st.wrap
        ? `<alignment${st.align ? ` horizontal="${st.align}"` : ""} vertical="center"${st.wrap ? ' wrapText="1"' : ""}/>`
        : "";
    const xf = `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1">${align}</xf>`;
    const i = this.xfs.push(xf) - 1;
    this.keys.set(key, i);
    return i;
  }

  toXml(): string {
    const nf = this.numFmts.length
      ? `<numFmts count="${this.numFmts.length}">${this.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join("")}</numFmts>`
      : "";
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${nf}` +
      `<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts>` +
      `<fills count="${this.fills.length}">${this.fills.join("")}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join("")}</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs>` +
      `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
    );
  }
}

function sheetXml(sheet: Sheet, styles: Styles): string {
  const cols = sheet.colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const rows = sheet.rows
    .map((row, r) => {
      const h = sheet.rowHeights?.[r];
      const cells = row
        .map((cell, c) => {
          const s = styles.id(cell.s);
          const a = `r="${ref(r, c)}"${s ? ` s="${s}"` : ""}`;
          if (cell.v === null || cell.v === "") return `<c ${a}/>`;
          if (typeof cell.v === "number" && Number.isFinite(cell.v)) return `<c ${a}><v>${cell.v}</v></c>`;
          return `<c ${a} t="inlineStr"><is><t xml:space="preserve">${xml(String(cell.v))}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}"${h ? ` ht="${h}" customHeight="1"` : ""}>${cells}</row>`;
    })
    .join("");
  const f = sheet.freeze;
  const pane =
    f && (f.rows || f.cols)
      ? `<pane${f.cols ? ` xSplit="${f.cols}"` : ""}${f.rows ? ` ySplit="${f.rows}"` : ""} topLeftCell="${ref(f.rows, f.cols)}" activePane="bottomRight" state="frozen"/>`
      : "";
  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map(([r1, c1, r2, c2]) => `<mergeCell ref="${ref(r1, c1)}:${ref(r2, c2)}"/>`).join("")}</mergeCells>`
    : "";
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` +
    `<cols>${cols}</cols><sheetData>${rows}</sheetData>${merges}</worksheet>`
  );
}

/** Stores files in a ZIP (deflate), the container format .xlsx uses. */
function zip(files: [name: string, data: string][]): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text, "utf8");
    const data = deflateRawSync(raw);
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(raw);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4); // version needed
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(8, 8); // deflate
    head.writeUInt32LE(0, 10); // time/date
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(nameBuf.length, 26);
    local.push(head, nameBuf, data);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(raw.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += head.length + nameBuf.length + data.length;
  }
  const cenSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cenSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}

export function workbook(sheet: Sheet): Buffer {
  const styles = new Styles();
  const ws = sheetXml(sheet, styles); // first, so every style used is registered
  // Excel sheet names: max 31 chars, none of : \ / ? * [ ]
  const name = xml(sheet.name.replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Sheet1");
  return zip([
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", styles.toXml()],
    ["xl/worksheets/sheet1.xml", ws],
  ]);
}
