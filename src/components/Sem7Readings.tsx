import data from "@/data/sem7-readings.json";

type Book = { title: string; url: string; label: string };
const papers: Record<string, { name: string; books: Book[] }> = data;
const normalize = (value: string) => value.normalize().replace(/\s+/g, " ").trim();

function BookLink({ book }: { book: Book }) {
  return (
    <a
      href={book.url || "https://books.google.com/books?q=" + encodeURIComponent(book.title)}
      target="_blank"
      rel="noopener noreferrer"
      className="ml-2 inline-block rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary underline underline-offset-2 hover:bg-primary/20 focus-visible:ring-2"
    >
      {book.label || "Search Google Books"} <span aria-hidden="true">↗</span>
    </a>
  );
}

export function ReadingLink({ code, title }: { code: string; title: string }) {
  const book = papers[code]?.books.find(item => normalize(item.title) === normalize(title));
  return book ? <BookLink book={book} /> : null;
}

export function ReadingNotice({ code }: { code?: string }) {
  if (code && !papers[code]) return null;
  return (
    <p className="mt-2 text-sm text-on-surface-variant">
      Links were checked by page title only. Editions and access may vary.
      Some listings require payment. Search links help you look up other titles.
    </p>
  );
}

export function ReadingDirectory() {
  return (
    <section id="semester-7-readings" className="mt-8 scroll-mt-24">
      <h2 className="text-xl font-bold">Semester 7 suggested readings</h2>
      <ReadingNotice />
      {Object.entries(papers).map(([code, paper]) => (
        <details key={code} className="mt-2 rounded-2xl bg-surface-container-low px-4">
          <summary className="cursor-pointer py-3 font-semibold text-primary hover:underline">
            {code} · {paper.name} ({paper.books.length})
          </summary>
          <ol className="list-decimal space-y-3 pb-4 pl-5 text-sm leading-relaxed">
            {paper.books.map((book, index) => (
              <li key={index} className="break-words">{book.title} <BookLink book={book} /></li>
            ))}
          </ol>
        </details>
      ))}
    </section>
  );
}
