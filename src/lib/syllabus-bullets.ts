/** Keep list labels attached to their text. Prefer numbered syllabus
 * topics over guessing sentence breaks within a structured list. */
export function splitIntoBullets(content: string): string[] {
  const text = content.replace(/\s+/g, " ").trim();
  if (!text) return [];
  const topics = text.split(/\s+(?=\d{1,2}\.\d{1,2}\.?\s+[^\d])/);
  if (topics.length > 1) return topics;
  return text.split(/(?<!\b[A-Za-z]\.)(?<!\b(?:Dr|Mr|Ms|Prof|Mrs|etc)\.)(?<=[.!?।॥])\s+(?=[A-Z0-9\u0980-\u09FF])/);
}
