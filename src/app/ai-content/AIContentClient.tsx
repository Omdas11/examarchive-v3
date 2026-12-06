"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/ToastContext";
import AiNotConfiguredNotice from "@/components/AiNotConfiguredNotice";
import { dispatchProfileRefreshEvent } from "@/lib/profile-events";
import { IconChevronRight, IconWarning } from "@/components/Icons";

const GENERATION_REQUEST_TIMEOUT_MS = 300_000;

interface AiPaperEntry {
  paperCode: string;
  paperName: string;
  subject: string;
  course: string;
  units: number;
}

interface AiGenerationListEntry {
  id: string;
  kind: string;
  paperCode: string;
  ticketsSpent: number;
  remakeOf: string | null;
  remakeCount: number;
  status: string;
  requestedModel: string | null;
  model: string | null;
  createdAt: number;
  downloadUrl: string | null;
}

interface AiNotesModelOption {
  id: string;
  label: string;
  provider: string;
  available: boolean;
  unavailableReason?: string;
}

const FALLBACK_MODEL_OPTIONS: AiNotesModelOption[] = [
  { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", provider: "gemini", available: true },
  {
    id: "gpt-4.1",
    label: "GPT-4.1",
    provider: "github-models",
    available: false,
    unavailableReason: "Not connected yet — no GitHub Models key is configured on the Worker.",
  },
  {
    id: "gpt-5",
    label: "GPT-5",
    provider: "github-models",
    available: false,
    unavailableReason: "Not connected yet — no GitHub Models key is configured on the Worker.",
  },
];
const DEFAULT_MODEL_ID = "gemini-3.6-flash";

/** Friendly label for a recorded model id (falls back to the raw id). */
function modelLabel(modelId: string | null | undefined): string {
  if (!modelId) return "";
  const option = FALLBACK_MODEL_OPTIONS.find((o) => o.id === modelId);
  if (option) return option.label;
  if (modelId === "gemini-3.5-flash-lite") return "Gemini 3.5 Flash Lite";
  if (modelId === "gemma-4-31b-it") return "Gemma 4";
  if (modelId === "openai/gpt-4o-mini") return "GPT-4o mini";
  return modelId;
}

interface AiNotesTicketStatus {
  access: string;
  isFounder: boolean;
  tickets: number;
  costs: {
    notes: number;
    questionsExtra: number;
    notesWithQuestions: number;
    solved: number;
    remake: number;
    freeRemakes: number;
  };
  cooldown: { remainingMs: number; remainingMinutes: number; cooldownMinutes: number };
  maintenance: boolean;
  configured: boolean;
  models: AiNotesModelOption[];
  defaultModel: string;
  generations: AiGenerationListEntry[];
}

function LoadingDots() {
  return (
    <span className="inline-flex items-end gap-1" aria-hidden="true">
      <span className="h-2 w-2 rounded-full bg-primary animate-bounce" />
      <span className="h-2 w-2 rounded-full bg-primary animate-bounce [animation-delay:150ms]" />
      <span className="h-2 w-2 rounded-full bg-primary animate-bounce [animation-delay:300ms]" />
    </span>
  );
}

function freeRemakesLeft(generation: AiGenerationListEntry): number {
  return Math.max(0, 2 - (generation.remakeCount ?? 0));
}

function formatWhen(epochMs: number): string {
  try {
    return new Date(epochMs).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function AIContentClient({
  isLoggedIn = true,
}: {
  isLoggedIn?: boolean;
}) {
  const { showToast } = useToast();
  const [papers, setPapers] = useState<AiPaperEntry[] | null>(null);
  const [papersFailed, setPapersFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AiPaperEntry | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [kind, setKind] = useState<"notes" | "solved">("notes");
  const [model, setModel] = useState<string>(DEFAULT_MODEL_ID);
  const [prompt, setPrompt] = useState("");
  const [includeQuestions, setIncludeQuestions] = useState(false);
  const [status, setStatus] = useState<AiNotesTicketStatus | null>(null);
  const [generating, setGenerating] = useState(false);
  const [remakingId, setRemakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generationStatus, setGenerationStatus] = useState<{
    tone: "info" | "success" | "error";
    message: string;
  } | null>(null);
  const [lastGeneration, setLastGeneration] = useState<{
    id: string;
    downloadUrl: string | null;
    ticketsCharged: number;
    provider: string | null;
    model: string | null;
    paperCode: string;
    kind: string;
  } | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const cost =
    kind === "solved"
      ? (status?.costs.solved ?? 5)
      : includeQuestions
        ? (status?.costs.notesWithQuestions ?? 8)
        : (status?.costs.notes ?? 5);
  const tickets = status?.tickets ?? null;
  const cooldownMs = status?.cooldown.remainingMs ?? 0;
  const onCooldown = cooldownMs > 0;
  // Picker options come from the server (single source of truth); the
  // local fallback only covers the first paint before status loads.
  const modelOptions = status?.models?.length ? status.models : FALLBACK_MODEL_OPTIONS;
  const pickedModel =
    modelOptions.some((o) => o.id === model && o.available)
      ? model
      : (status?.defaultModel ?? DEFAULT_MODEL_ID);
  const unavailableModels = modelOptions.filter((o) => !o.available);

  const suggestions = useMemo(() => {
    if (!papers) return [];
    const q = query.trim().toLowerCase();
    if (!q) return papers;
    return papers.filter(
      (p) =>
        p.paperCode.toLowerCase().includes(q) ||
        p.paperName.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q),
    );
  }, [papers, query]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ai/papers")
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { papers?: AiPaperEntry[] };
      })
      .then((data) => {
        if (!cancelled && data?.papers) setPapers(data.papers);
        if (!cancelled && !data?.papers) setPapersFailed(true);
      })
      .catch(() => {
        if (!cancelled) setPapersFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function onClickOutside(event: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function refreshStatus() {
    fetch("/api/ai/generate")
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AiNotesTicketStatus;
      })
      .then((data) => {
        if (data) setStatus(data);
      })
      .catch(() => {});
  }

  useEffect(() => {
    refreshStatus();
  }, []);

  function pickPaper(paper: AiPaperEntry) {
    setSelected(paper);
    setQuery(`${paper.paperCode} — ${paper.paperName}`);
    setPickerOpen(false);
  }

  function resolvePaperCode(): string | null {
    if (selected) return selected.paperCode;
    const typed = query.trim().toUpperCase();
    if (!typed) return null;
    // List loaded: only an exact code match counts — otherwise the user
    // must pick a paper from the dropdown.
    if (papers) {
      const match = papers.find((p) => p.paperCode.toUpperCase() === typed);
      return match ? match.paperCode : null;
    }
    // List failed to load: fall back to whatever code was typed.
    return typed;
  }

  async function downloadBlobResponse(response: Response): Promise<{
    generationId: string | null;
    downloadUrl: string | null;
    ticketsCharged: number;
    provider: string | null;
    model: string | null;
    freeRemakesLeft: number | null;
  }> {
    const blob = await response.blob();
    const generationId = response.headers.get("X-AI-Notes-Generation-Id");
    const downloadUrl = response.headers.get("X-AI-Notes-Download-Url");
    const provider = response.headers.get("X-AI-Notes-Provider");
    const model = response.headers.get("X-AI-Notes-Model");
    const charged = Number(response.headers.get("X-AI-Notes-Tickets-Charged") ?? "0");
    const freeLeftRaw = response.headers.get("X-AI-Notes-Free-Remakes-Left");
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const fileNameMatch = /filename="([^"]+)"/.exec(disposition);
    const fileName = fileNameMatch?.[1] ?? "ai-notes.pdf";
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return {
      generationId,
      downloadUrl,
      ticketsCharged: Number.isFinite(charged) ? charged : 0,
      provider,
      model,
      freeRemakesLeft: freeLeftRaw === null ? null : Number(freeLeftRaw),
    };
  }

  async function runGenerationRequest(
    endpoint: string,
    body: Record<string, unknown>,
    opts: { isRemake: boolean; paperCode: string; kindLabel: string },
  ) {
    if (generating || remakingId) return;
    setError(null);
    if (opts.isRemake) {
      setRemakingId(String(body.generationId ?? ""));
    } else {
      setGenerating(true);
    }
    setGenerationStatus({
      tone: "info",
      message: opts.isRemake
        ? "Remaking your PDF. This can take a minute — please wait…"
        : "Generating your PDF. This can take a minute — please wait…",
    });
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const controller = new AbortController();
      timeoutId = setTimeout(() => controller.abort(), GENERATION_REQUEST_TIMEOUT_MS);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        let failureMessage = "Failed to generate the PDF.";
        let code = "";
        try {
          const data = (await response.json()) as {
            error?: string;
            code?: string;
            balance?: number;
            cost?: number;
            retryAfterMinutes?: number;
          };
          if (typeof data?.error === "string" && data.error) {
            failureMessage = data.error;
          }
          code = data?.code ?? "";
          if (code === "INSUFFICIENT_TICKETS") {
            failureMessage += " Get more Tickets from the Shop.";
          }
        } catch {
          // Keep the default message.
        }
        setError(failureMessage);
        setGenerationStatus({ tone: "error", message: failureMessage });
        return;
      }
      const downloaded = await downloadBlobResponse(response);
      if (downloaded.generationId) {
        setLastGeneration({
          id: downloaded.generationId,
          downloadUrl: downloaded.downloadUrl,
          ticketsCharged: downloaded.ticketsCharged,
          provider: downloaded.provider,
          model: downloaded.model,
          paperCode: opts.paperCode,
          kind: opts.kindLabel,
        });
      }
      dispatchProfileRefreshEvent();
      refreshStatus();
      const modelNote = downloaded.model
        ? ` Model: ${modelLabel(downloaded.model)}.`
        : "";
      const successMessage =
        downloaded.ticketsCharged > 0
          ? `Your PDF downloaded (${downloaded.ticketsCharged} Tickets used).${modelNote}`
          : `Your PDF downloaded — no Tickets charged.${modelNote}`;
      setGenerationStatus({ tone: "success", message: successMessage });
      showToast(successMessage, "success");
    } catch (err) {
      const failureMessage =
        err instanceof DOMException && err.name === "AbortError"
          ? "Request timed out while generating. Please try again."
          : err instanceof Error
            ? err.message
            : "Network error. Please try again.";
      setError(failureMessage);
      setGenerationStatus({ tone: "error", message: failureMessage });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setGenerating(false);
      setRemakingId(null);
    }
  }

  async function generate() {
    const paperCode = resolvePaperCode();
    if (!paperCode) {
      setError("Pick a paper first.");
      return;
    }
    await runGenerationRequest(
      "/api/ai/generate",
      {
        kind,
        paperCode,
        prompt: prompt.trim() || undefined,
        includeQuestions: kind === "notes" ? includeQuestions : undefined,
        model: pickedModel,
      },
      { isRemake: false, paperCode, kindLabel: kind },
    );
  }

  async function remake(generationId: string, paperCode: string, kindLabel: string) {
    await runGenerationRequest(
      "/api/ai/remake",
      // The server remakes with the original generation's recorded model
      // when one exists; the pick below is only the fallback for
      // pre-picker generations with no recorded model.
      { generationId, model: pickedModel },
      { isRemake: true, paperCode, kindLabel },
    );
  }

  const canGenerate =
    isLoggedIn && !generating && !remakingId && !onCooldown && resolvePaperCode() !== null;
  const doneGenerations = (status?.generations ?? []).filter((g) => g.status === "done");

  return (
    <div className="relative min-h-screen bg-surface px-4 py-8 text-on-surface">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header className="rounded-2xl border border-outline-variant/30 bg-surface-container p-6 shadow-lift">
          <h1 className="flex flex-wrap items-center gap-2 text-3xl font-bold">
            AI Notes
          </h1>
          <p className="mt-2 text-on-surface-variant">
            Generate exam-ready notes for a whole paper, or a fully solved
            past-year question paper — grounded on your syllabus and the real
            question papers.
          </p>
          <p className="mt-1 text-xs text-on-surface-variant">
            AI Notes is experimental — generations may fail or change while we
            improve it. Check every answer against your syllabus.
          </p>
          <div className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <span>
              {typeof tickets === "number" ? `${tickets} Tickets` : "Tickets…"}
            </span>
            <span aria-hidden="true">·</span>
            <span>Notes {status?.costs.notes ?? 5} Tickets</span>
            <span aria-hidden="true">·</span>
            <span>
              Notes + past-year questions {status?.costs.notesWithQuestions ?? 8} Tickets
            </span>
            <span aria-hidden="true">·</span>
            <span>Solved paper {status?.costs.solved ?? 5} Tickets</span>
          </div>
          {onCooldown ? (
            <p className="mt-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
              New generations unlock in {status?.cooldown.remainingMinutes ?? 1} minute(s).
              Remakes are not affected.
            </p>
          ) : null}
        </header>
        <AiNotConfiguredNotice />
        {!isLoggedIn ? (
          <div
            role="status"
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5"
          >
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
              Sign in to use AI Notes
            </p>
            <p className="mt-1 text-sm text-on-surface-variant">
              You need a free ExamArchive account to generate notes — 5 Tickets
              per paper.
            </p>
            <a
              href="/login?redirect=/ai-content"
              className="btn-primary mt-3 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              Sign in with Google
            </a>
          </div>
        ) : null}

        <section className="card border border-outline-variant/30 p-5">
          <div className="flex flex-nowrap gap-2" role="group" aria-label="What to generate">
            <button
              type="button"
              onClick={() => setKind("notes")}
              disabled={generating || !isLoggedIn}
              aria-pressed={kind === "notes"}
              className={`min-w-0 flex-1 whitespace-nowrap rounded-xl px-2 py-2 text-xs font-semibold sm:px-4 sm:text-sm ${
                kind === "notes"
                  ? "btn-primary"
                  : "border border-outline-variant/40 hover:bg-surface-container-low"
              }`}
            >
              Notes — whole paper
            </button>
            <button
              type="button"
              onClick={() => setKind("solved")}
              disabled={generating || !isLoggedIn}
              aria-pressed={kind === "solved"}
              className={`min-w-0 flex-1 whitespace-nowrap rounded-xl px-2 py-2 text-xs font-semibold sm:px-4 sm:text-sm ${
                kind === "solved"
                  ? "btn-primary"
                  : "border border-outline-variant/40 hover:bg-surface-container-low"
              }`}
            >
              Solved question paper
            </button>
          </div>

          <div
            className="mt-3 flex flex-nowrap gap-2"
            role="group"
            aria-label="Model"
          >
            {modelOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setModel(option.id)}
                disabled={!option.available || generating || !isLoggedIn}
                aria-pressed={pickedModel === option.id}
                title={
                  option.available
                    ? undefined
                    : (option.unavailableReason ??
                      "Not connected yet — needs a provider key on the Worker.")
                }
                className={`min-w-0 flex-1 whitespace-nowrap rounded-xl px-2 py-2 text-xs font-semibold sm:px-4 sm:text-sm ${
                  pickedModel === option.id
                    ? "btn-primary"
                    : "border border-outline-variant/40 hover:bg-surface-container-low"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {unavailableModels.length > 0 ? (
            <p className="mt-1 text-xs text-on-surface-variant">
              {unavailableModels.map((o) => o.label).join(" and ")}{" "}
              {unavailableModels.length > 1 ? "aren't" : "isn't"} connected yet —{" "}
              {unavailableModels.length > 1 ? "they need" : "it needs"} a provider
              key on the Worker. {modelLabel(pickedModel)} is used for now; if it
              fails, the chain falls back and the PDF records the model that
              actually generated it.
            </p>
          ) : null}

          <div className="mt-4 grid gap-4">
            <div ref={pickerRef} className="relative">
              <label className="mb-1 block text-sm font-semibold" htmlFor="ai-notes-paper">
                Paper
              </label>
              {papersFailed ? (
                <input
                  id="ai-notes-paper"
                  className="input-field w-full"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setSelected(null);
                  }}
                  placeholder="Type the paper code directly — e.g. PHYDSC401T"
                  disabled={generating || !isLoggedIn}
                  maxLength={120}
                  autoComplete="off"
                />
              ) : (
                <>
                  <button
                    type="button"
                    id="ai-notes-paper"
                    className="input-field flex items-center justify-between gap-2 text-left"
                    onClick={() => {
                      // Fresh search each time the panel opens, so the full
                      // list shows; the selection itself is kept.
                      if (!pickerOpen) setQuery("");
                      setPickerOpen((open) => !open);
                    }}
                    disabled={generating || !isLoggedIn}
                    aria-expanded={pickerOpen}
                    aria-controls="ai-notes-paper-list"
                    aria-haspopup="listbox"
                  >
                    <span
                      className={`min-w-0 truncate ${
                        selected ? "" : "text-on-surface-variant"
                      }`}
                    >
                      {selected
                        ? `${selected.paperCode} — ${selected.paperName}`
                        : "Choose a paper…"}
                    </span>
                    <IconChevronRight
                      size={16}
                      className={`shrink-0 transition-transform ${
                        pickerOpen ? "rotate-90" : ""
                      }`}
                    />
                  </button>
                  {pickerOpen ? (
                    <div className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-outline-variant/40 bg-surface shadow-lift">
                      <div className="sticky top-0 border-b border-outline-variant/30 bg-surface p-2">
                        <input
                          className="input-field w-full"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          placeholder="Search by code or name…"
                          autoFocus
                          autoComplete="off"
                          aria-label="Search papers"
                        />
                      </div>
                      <ul id="ai-notes-paper-list" role="listbox">
                        {suggestions.map((paper) => (
                          <li key={paper.paperCode}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={selected?.paperCode === paper.paperCode}
                              onClick={() => pickPaper(paper)}
                              className="block w-full px-4 py-2 text-left text-sm hover:bg-surface-container-low"
                            >
                              <span className="font-semibold">{paper.paperCode}</span>
                              {" — "}
                              {paper.paperName}
                              <span className="block text-xs text-on-surface-variant">
                                {paper.subject}
                                {paper.units ? ` · ${paper.units} units` : ""}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {suggestions.length === 0 ? (
                        <p className="px-4 py-3 text-sm text-on-surface-variant">
                          {papers
                            ? "No papers match your search."
                            : "Loading papers…"}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
              {papersFailed ? (
                <p className="mt-1 text-xs text-on-surface-variant">
                  Paper list could not be loaded — type the paper code directly.
                </p>
              ) : null}
              {selected ? (
                <p className="mt-1 text-xs text-on-surface-variant">
                  {selected.paperCode} — {selected.paperName} · {selected.units} units
                </p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold" htmlFor="ai-notes-prompt">
                Your prompt (optional)
              </label>
              <textarea
                id="ai-notes-prompt"
                className="input-field w-full"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder={
                  kind === "solved"
                    ? "e.g. Show full working for every numerical, and add a one-line exam tip per question."
                    : "e.g. Focus on derivations and exam-style numericals; keep definitions short."
                }
                disabled={generating || !isLoggedIn}
                maxLength={500}
                rows={3}
              />
              <p className="mt-1 text-xs text-on-surface-variant">
                Guides the generation for the full paper&apos;s syllabus.
              </p>
            </div>

            {kind === "notes" ? (
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4"
                  checked={includeQuestions}
                  onChange={(event) => setIncludeQuestions(event.target.checked)}
                  disabled={generating || !isLoggedIn}
                />
                <span>
                  Include past-year questions (+{status?.costs.questionsExtra ?? 3} Tickets)
                  <span className="block text-xs text-on-surface-variant">
                    Adds the paper&apos;s real past-year questions into the notes, with
                    answer pointers. Only papers with a verified past-year paper can
                    use this.
                  </span>
                </span>
              </label>
            ) : (
              <p className="text-xs text-on-surface-variant">
                Solves the most recent verified past-year paper for this code, question
                by question. If no past-year paper exists for the code yet, the
                generation will tell you.
              </p>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <p className="text-sm" aria-live="polite">
              Cost: <strong>{cost} Tickets</strong>
              {typeof tickets === "number" ? (
                <>
                  {" "}· your balance: <strong>{tickets} Tickets</strong>
                  {tickets < cost && !status?.isFounder ? (
                    <>
                      {" "}—{" "}
                      <a href="/shop" className="font-semibold text-primary underline">
                        get more Tickets
                      </a>
                    </>
                  ) : null}
                </>
              ) : null}
              {status?.isFounder ? " · founder — free" : ""}
            </p>
            <button
              onClick={() => void generate()}
              disabled={!canGenerate}
              aria-busy={generating}
              aria-live="polite"
              className="btn-primary relative inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl px-5 py-3 text-sm font-semibold transition-all duration-300 before:absolute before:inset-0 before:-translate-x-full before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:content-[''] hover:before:animate-[shimmer_1.4s_ease-in-out_infinite] disabled:cursor-not-allowed disabled:opacity-60"
              type="button"
            >
              {generating ? (
                <>
                  Generating…
                  <LoadingDots />
                </>
              ) : onCooldown ? (
                `Wait ${status?.cooldown.remainingMinutes ?? 1} min for a new generation`
              ) : kind === "solved" ? (
                `Generate solved paper — ${cost} Tickets`
              ) : (
                `Generate AI Notes PDF — ${cost} Tickets`
              )}
            </button>
            {lastGeneration?.downloadUrl ? (
              <div className="flex flex-wrap gap-2">
                <a
                  href={lastGeneration.downloadUrl}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-outline-variant/40 px-5 py-3 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-low"
                >
                  Re-download the PDF
                </a>
                <button
                  onClick={() =>
                    void remake(
                      lastGeneration.id,
                      lastGeneration.paperCode,
                      lastGeneration.kind,
                    )
                  }
                  disabled={generating || remakingId !== null}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-outline-variant/40 px-5 py-3 text-sm font-semibold text-on-surface transition-colors hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-60"
                  type="button"
                >
                  {remakingId === lastGeneration.id
                    ? "Remaking…"
                    : "Remake this PDF (first 2 remakes free)"}
                </button>
              </div>
            ) : null}
            <p className="text-xs text-on-surface-variant">
              First 2 remakes of a generation are free; the 3rd remake onwards
              costs {status?.costs.remake ?? 2} Tickets each. Remakes never trigger
              the 30-minute cooldown. A failed generation is refunded in full.
            </p>
          </div>
          {generationStatus ? (
            <p
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className={`mt-3 text-sm ${
                generationStatus.tone === "success"
                  ? "text-green-700"
                  : generationStatus.tone === "error"
                    ? "text-error"
                    : "text-on-surface-variant"
              }`}
            >
              {generationStatus.message}
            </p>
          ) : null}
          {error && generationStatus?.tone !== "error" ? (
            <p className="mt-3 inline-flex items-center gap-1 text-sm text-error">
              <IconWarning size={14} /> {error}
            </p>
          ) : null}
        </section>

        {doneGenerations.length > 0 ? (
          <section className="card border border-outline-variant/30 p-5">
            <h2 className="text-lg font-semibold">Your recent generations</h2>
            <p className="mt-1 text-xs text-on-surface-variant">
              PDFs are stored for you — re-download any of them, or remake one.
            </p>
            <ul className="mt-3 divide-y divide-outline-variant/30">
              {doneGenerations.map((g) => {
                const freeLeft = freeRemakesLeft(g);
                const remakeCost = freeLeft > 0 ? 0 : (status?.costs.remake ?? 2);
                return (
                  <li key={g.id} className="flex flex-wrap items-center gap-2 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">
                        {g.kind === "solved" ? "Solved paper" : "Notes"} — {g.paperCode}
                      </p>
                      <p className="text-xs text-on-surface-variant">
                        {formatWhen(g.createdAt)} · {g.ticketsSpent} Tickets
                        {g.model ? ` · ${modelLabel(g.model)}` : ""}
                        {g.requestedModel && g.model && g.requestedModel !== g.model
                          ? ` (picked ${modelLabel(g.requestedModel)})`
                          : ""}
                        {g.remakeOf ? " · remake" : ""}
                        {g.remakeCount > 0 ? ` · remade ${g.remakeCount}x` : ""}
                      </p>
                    </div>
                    {g.downloadUrl ? (
                      <a
                        href={g.downloadUrl}
                        className="rounded-xl border border-outline-variant/40 px-3 py-2 text-xs font-semibold hover:bg-surface-container-low"
                      >
                        Re-download
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void remake(g.id, g.paperCode, g.kind)}
                      disabled={generating || remakingId !== null}
                      className="rounded-xl border border-outline-variant/40 px-3 py-2 text-xs font-semibold hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {remakingId === g.id
                        ? "Remaking…"
                        : freeLeft > 0
                          ? `Remake (free, ${freeLeft} left)`
                          : `Remake (${remakeCost} Tickets)`}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
