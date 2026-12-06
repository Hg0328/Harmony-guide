/** Minimal PDF writer: one full-width JPEG image per page. No dependencies. */
export interface PdfPage {
  jpeg: Uint8Array;
  /** Pixel size of the JPEG. */
  width: number;
  height: number;
}

export const PDF_PAGE_W = 595; // A4 portrait in points
export const PDF_PAGE_H = 842;
export const PDF_MARGIN = 36;

const enc = new TextEncoder();

export function jpegPagesToPdf(pages: readonly PdfPage[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: string | Uint8Array) => {
    const b = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(b);
    length += b.length;
  };
  const beginObj = (id: number) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
  };

  // Object ids: 1 catalog, 2 pages, then per page i: 3+3i page, 4+3i content, 5+3i image.
  push("%PDF-1.4\n");
  beginObj(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  beginObj(2);
  push(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}] >>\nendobj\n`);

  pages.forEach((p, i) => {
    const pageId = 3 + 3 * i;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    const drawW = PDF_PAGE_W - 2 * PDF_MARGIN;
    const drawH = (drawW * p.height) / p.width;
    const content = `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${PDF_MARGIN} ${(PDF_PAGE_H - PDF_MARGIN - drawH).toFixed(2)} cm /Im0 Do Q`;
    beginObj(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_W} ${PDF_PAGE_H}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    beginObj(contentId);
    push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
    beginObj(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
    );
    push(p.jpeg);
    push("\nendstream\nendobj\n");
  });

  const xrefAt = length;
  const total = 3 + 3 * pages.length;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let id = 1; id < total; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}
