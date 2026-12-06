import { CHUNK_EXTRA_H, SCORE_FONT_FAMILY, drawScore, scoreLayout, type ScoreInput } from "./render";
import { jpegPagesToPdf, PDF_MARGIN, PDF_PAGE_H, PDF_PAGE_W, type PdfPage } from "./pdf";

const HEADER_UNITS = 64; // title block height on the first page, in SVG units

function canvasJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => (blob ? resolve(new Uint8Array(await blob.arrayBuffer())) : reject(new Error("JPEG encoding failed."))),
      "image/jpeg",
      0.92,
    );
  });
}

/**
 * Render the score off-screen and return it as a PDF (one JPEG per A4 page, whole systems per page).
 * Each page is drawn with VexFlow on its own canvas, so memory stays small for long songs.
 * Nothing is added to the visible page. Browser only.
 */
export async function scoreToPdf(input: ScoreInput, title: string, subtitle: string): Promise<Uint8Array> {
  const layout = scoreLayout(input);
  if (!layout) throw new Error("There are no notes to write down.");

  const ptPerUnit = (PDF_PAGE_W - 2 * PDF_MARGIN) / layout.width;
  const pageContentUnits = (PDF_PAGE_H - 2 * PDF_MARGIN) / ptPerUnit;
  const perFirst = Math.max(1, Math.floor((pageContentUnits - HEADER_UNITS - CHUNK_EXTRA_H) / layout.systemH));
  const perOther = Math.max(1, Math.floor((pageContentUnits - CHUNK_EXTRA_H) / layout.systemH));

  const pages: PdfPage[] = [];
  let row = 0;
  while (row < layout.rows) {
    const first = pages.length === 0;
    const count = Math.min(first ? perFirst : perOther, layout.rows - row);
    const rowsCanvas = document.createElement("canvas");
    await drawScore(rowsCanvas, input, [row, row + count]);

    const page = document.createElement("canvas");
    const ratio = rowsCanvas.width / layout.width; // device pixels per score unit
    const headerPx = first ? Math.round(HEADER_UNITS * ratio) : 0;
    page.width = rowsCanvas.width;
    page.height = headerPx + rowsCanvas.height;
    const c = page.getContext("2d");
    if (!c) throw new Error("Canvas is not available.");
    c.fillStyle = "#fff";
    c.fillRect(0, 0, page.width, page.height);
    if (first) {
      c.fillStyle = "#000";
      c.font = `bold ${22 * ratio}px ${SCORE_FONT_FAMILY}`;
      c.fillText(title, 10 * ratio, 28 * ratio);
      c.font = `${12 * ratio}px ${SCORE_FONT_FAMILY}`;
      c.fillText(subtitle, 10 * ratio, 50 * ratio);
    }
    c.drawImage(rowsCanvas, 0, headerPx);
    pages.push({ jpeg: await canvasJpeg(page), width: page.width, height: page.height });
    row += count;
  }
  return jpegPagesToPdf(pages);
}

/**
 * "곡제목_3명_멜로디+3도위+베이스.pdf": Korean is kept as is; only characters that file systems or browsers reject
 * are replaced. Part labels come as "가수 N · 3도 위"; the "가수 N ·" prefix is dropped.
 */
export function scoreFileName(title: string, partLabels: readonly string[]): string {
  const clean = (t: string) =>
    t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/\s+/g, "").replace(/^[._]+|_+$/g, "").trim();
  const names = partLabels.map((l) => clean(l.split("·").pop() ?? l)).filter(Boolean).join("+");
  const base = [clean(title) || "악보", `${partLabels.length}명`, names].filter(Boolean).join("_");
  return `${Array.from(base).slice(0, 80).join("")}.pdf`;
}

/** Trigger a browser download of a PDF. */
export function downloadPdf(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
