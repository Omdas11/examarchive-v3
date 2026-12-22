import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type SyllabusExport = { markdown: string; maxPages: number };

// Keep Latin text selectable. Let the browser shape scripts absent from
// the built-in PDF fonts, using a high resolution canvas for those lines.
export async function syllabusBytes({ markdown, maxPages }: SyllabusExport) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const green = rgb(0.02, 0.39, 0.31);
  function addPage() {
    if (pdf.getPageCount() >= maxPages) throw new Error("Syllabus exceeds the PDF page limit.");
    const page = pdf.addPage([595, 842]);
    page.drawText("ExamArchive  /  Syllabus", { x: 44, y: 800, size: 11, font: bold, color: green });
    page.drawText(String(pdf.getPageCount()), { x: 536, y: 26, size: 10, font: regular });
    return page;
  }
  let page = addPage();
  let y = 766;
  for (const raw of markdown.split("\n")) {
    const text = raw.replace(/^#{1,2} /, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const size = raw.startsWith("# ") ? 18 : raw.startsWith("## ") ? 14 : 11;
    const font = size > 11 ? bold : regular;
    const native = [...text].every(c => supported.has(c.codePointAt(0)!));
    const canvas = !native && typeof document !== "undefined" ? document.createElement("canvas") : null;
    const ctx = canvas?.getContext("2d");
    if (!native && !ctx) throw new Error("Open this syllabus in ExamArchive to export multilingual text.");
    if (ctx && canvas) {
      canvas.width = 507 * 3;
      canvas.height = (size + 10) * 3;
      ctx.scale(3, 3);
      ctx.font = `${size > 11 ? "bold " : ""}${size}px sans-serif`;
    }
    const width = (s: string) => ctx ? ctx.measureText(s).width : font.widthOfTextAtSize(s, size);
    async function draw(line: string) {
      if (y < 48 + size) { page = addPage(); y = 766; }
      if (ctx && canvas) {
        ctx.clearRect(0, 0, 507, size + 10);
        ctx.fillStyle = size > 11 ? "#05634f" : "#111827";
        ctx.fillText(line, 0, size + 2);
        const image = await pdf.embedPng(canvas.toDataURL());
        page.drawImage(image, { x: 44, y: y - 8, width: 507, height: size + 10 });
      } else {
        page.drawText(line, { x: 44, y, size, font, color: size > 11 ? green : rgb(.07,.1,.16) });
      }
      y -= size + 9;
    }
    let line = "";
    for (let word of text.split(" ")) {
      if (line && width(line + " " + word) > 507) { await draw(line); line = ""; }
      if (width(word) > 507) {
        let part = "";
        for (const c of word) {
          if (width(part + c) > 507) { await draw(part); part = ""; }
          part += c;
        }
        word = part;
      }
      line = line ? line + " " + word : word;
    }
    if (line) await draw(line);
    y -= 5;
  }
  return pdf.save();
}

export async function syllabusBlob(input: SyllabusExport) {
  return new Blob([new Uint8Array(await syllabusBytes(input))], { type: "application/pdf" });
}
