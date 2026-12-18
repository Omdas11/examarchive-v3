import Link from "next/link";
import { practiceTiming } from "@/lib/paper-study";
import type { PaperStudyData } from "@/lib/related-questions";
import type { Paper } from "@/types";

type Props = Pick<PaperStudyData, "stats" | "comparisons"> & {
  paper: Paper;
};

export default function PaperPractice({ paper, stats, comparisons }: Props) {
  const timing = practiceTiming(paper.duration, paper.marks);
  if (!timing && !stats) return null;
  const marks = stats?.marks.filter(m => Number(m.marks) > 0) ?? [];

  return (
    <section aria-labelledby="practice-title" className="rounded-3xl border border-outline-variant/20 bg-surface p-5 sm:p-8 space-y-5">
      <h2 id="practice-title" className="text-xl font-extrabold tracking-tight">
        Practise {paper.course_code || paper.title} · {paper.year}
      </h2>
      {timing && (
        <p className="text-sm leading-relaxed">
          For a {paper.duration}-minute, {paper.marks}-mark practice run, set aside {timing.reserve} minutes
          for reading and review. That leaves about <strong>{timing.minutesPerMark.toFixed(1)} minutes per mark</strong> for writing.
          Adjust for long calculations or diagrams.
        </p>
      )}
      {stats && (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="font-bold">Question entries by unit or section</h3>
              <dl className="mt-2 divide-y divide-outline-variant/20 text-sm">
                {stats.units.map(({ name, questionCount }) => (
                  <div className="flex justify-between gap-3 py-2" key={name}>
                    <dt className="break-words min-w-0">{name}</dt>
                    <dd className="font-bold tabular-nums">{questionCount}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {marks.length > 0 && (
              <div>
                <h3 className="font-bold">Marks per entry</h3>
                <dl className="mt-2 divide-y divide-outline-variant/20 text-sm">
                  {marks.map(({ marks: value, count }) => (
                    <div key={value} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <dt>{value} {Number(value) === 1 ? "mark" : "marks"}</dt>
                      <dd className="font-bold tabular-nums">
                        {count} {count === 1 ? "entry" : "entries"}
                        {timing && Number(value) <= (paper.marks ?? 0) && (
                          <span className="font-normal"> · ~{Math.max(1, Math.round(Number(value) * timing.minutesPerMark))} min each</span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
          <p className="text-sm leading-relaxed text-on-surface-variant">
            We counted {stats.totalQuestions} numbered {stats.totalQuestions === 1 ? "entry" : "entries"} in
            the transcription, including alternatives and separately numbered parts. Only visible mark
            labels are counted. Check the PDF for required questions and marks.
          </p>
        </>
      )}
      {comparisons.length > 0 && (
        <div className="border-t border-outline-variant/20 pt-4">
          <h3 className="font-bold">Repeated wording across editions</h3>
          <ul className="mt-2 flex flex-wrap gap-3">
            {comparisons.map(({ id, year, matches }) => (
              <li key={id}>
                <Link href={`/paper/${id}`} prefetch={false} className="text-sm font-bold text-primary underline">
                  {year} · {matches} exact {matches === 1 ? "match" : "matches"}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
            Each distinct prompt of at least 15 characters counts once per comparison.
            Rewording and transcription errors can hide matches. Use the other edition to
            practise the same method on a different problem.
          </p>
        </div>
      )}
    </section>
  );
}
