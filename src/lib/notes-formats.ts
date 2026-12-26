import type { Sem2Resource } from "./notes-sem2";

export const formats = ["External Notes PDFs", "Courses & Videos", "Web References", "Textbooks & Readings"] as const;
export type Format = typeof formats[number];

export function formatOf({ kind, url }: Sem2Resource): Format {
  if (/textbook|ebook/i.test(kind)) return formats[3];
  if (/pdf/i.test(kind) || /\.pdf(?:[?#]|$)/i.test(url)) return formats[0];
  if (/lecture|course|video/i.test(kind)) return formats[1];
  return formats[2];
}
