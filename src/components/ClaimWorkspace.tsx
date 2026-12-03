"use client";

import { useEffect, useMemo, useState } from "react";
import type { AnalysisResult, SentenceAnalysis } from "@/lib/schema";
import { exportAsCSV, exportAsJSON } from "@/lib/export";
import { SAMPLE_PASSAGES } from "@/lib/samples";

type CategoryFilter = "all" | "factual_claim" | "opinion" | "non_claim";

interface HistoryEntry {
  id: string;
  timestamp: string;
  preview: string;
  sourceText: string;
  result: AnalysisResult;
}

const STORAGE_KEY = "claim_detector_history_v1";
const MAX_CHARS = 5000;
const MAX_HISTORY = 15;

export default function ClaimWorkspace() {
  const [inputText, setInputText] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [analyzedText, setAnalyzedText] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [minScore, setMinScore] = useState(0);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // Hydration-safe localStorage load
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setHistory(JSON.parse(saved));
      }
    } catch {
      // Ignore storage access errors in private browsing modes
    }
  }, []);

  const persistHistory = (next: HistoryEntry[]) => {
    setHistory(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const handleAnalyze = async () => {
    const trimmed = inputText.trim();
    if (trimmed.length < 10) {
      setError("Enter at least 10 characters to analyze.");
      return;
    }

    setIsLoading(true);
    setError(null);
    setSelectedId(null);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Analysis failed. Please try again.");
        return;
      }

      const parsed = data as AnalysisResult;
      setResult(parsed);
      setAnalyzedText(trimmed);

      const firstClaim = parsed.sentences.find(
        (s) => s.category === "factual_claim"
      );
      if (firstClaim) setSelectedId(firstClaim.id);

      const newEntry: HistoryEntry = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        preview: trimmed.slice(0, 90) + (trimmed.length > 90 ? "..." : ""),
        sourceText: trimmed,
        result: parsed,
      };
      persistHistory([newEntry, ...history].slice(0, MAX_HISTORY));
    } catch {
      setError("Network error. Confirm the server is running and try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const loadFromHistory = (entry: HistoryEntry) => {
    setInputText(entry.sourceText);
    setAnalyzedText(entry.sourceText);
    setResult(entry.result);
    setSelectedId(null);
    setError(null);
    setShowHistory(false);
  };

  const deleteHistoryItem = (id: string) => {
    persistHistory(history.filter((item) => item.id !== id));
  };

  const filteredSentences = useMemo(() => {
    if (!result) return [];
    return result.sentences.filter((s) => {
      const matchesCategory =
        categoryFilter === "all" || s.category === categoryFilter;
      const matchesScore = s.check_worthiness >= minScore;
      return matchesCategory && matchesScore;
    });
  }, [result, categoryFilter, minScore]);

  const claimDensity = useMemo(() => {
    if (!result || result.summary.total_sentences === 0) return 0;
    return Math.round(
      (result.summary.factual_claims_count / result.summary.total_sentences) *
        100
    );
  }, [result]);

  const getHighlightClasses = (s: SentenceAnalysis, isSelected: boolean) => {
    const ring = isSelected ? "ring-2 ring-white/80" : "";
    if (s.category === "factual_claim" && s.check_worthiness >= 70) {
      return `bg-red-500/25 border-b-2 border-red-500 text-white hover:bg-red-500/35 ${ring}`;
    }
    if (s.category === "factual_claim") {
      return `bg-yellow-400/20 border-b-2 border-yellow-400 text-zinc-100 hover:bg-yellow-400/30 ${ring}`;
    }
    if (s.category === "opinion") {
      return `bg-white/10 border-b border-zinc-400 text-zinc-200 hover:bg-white/15 ${ring}`;
    }
    return `text-zinc-400 hover:bg-white/5 ${ring}`;
  };

  const getBadgeClasses = (s: SentenceAnalysis) => {
    if (s.category === "factual_claim" && s.check_worthiness >= 70) {
      return "bg-red-500/20 text-red-300 border border-red-500/40";
    }
    if (s.category === "factual_claim") {
      return "bg-yellow-400/15 text-yellow-200 border border-yellow-400/40";
    }
    if (s.category === "opinion") {
      return "bg-white/10 text-zinc-200 border border-white/20";
    }
    return "bg-zinc-800/80 text-zinc-400 border border-zinc-700";
  };

  const formatCategory = (cat: SentenceAnalysis["category"]) => {
    if (cat === "factual_claim") return "Factual Claim";
    if (cat === "opinion") return "Opinion";
    return "Non-Claim";
  };

  return (
    <div className="min-h-screen bg-black text-zinc-100 selection:bg-white selection:text-black">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-black/75 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />
            <h1 className="text-sm font-semibold tracking-widest uppercase text-white">
              ClaimLens
            </h1>
            <span className="hidden text-xs text-zinc-500 sm:inline">
              NLP Check-Worthiness Detector
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
          >
            History ({history.length})
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* History Drawer */}
        {showHistory && (
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-md">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold tracking-wider uppercase text-zinc-400">
                Recent Scans (Saved Locally)
              </h2>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => persistHistory([])}
                  className="text-xs text-red-400 hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <p className="text-sm text-zinc-500">
                No saved scans yet. Run an analysis to store it here.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="group flex flex-col justify-between rounded-xl border border-white/10 bg-black/60 p-3 transition hover:border-white/25"
                  >
                    <button
                      type="button"
                      onClick={() => loadFromHistory(item)}
                      className="text-left"
                    >
                      <p className="line-clamp-2 text-xs text-zinc-200">
                        {item.preview}
                      </p>
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500">
                        <span>
                          {item.result.summary.factual_claims_count} claims
                        </span>
                        <span>•</span>
                        <span>
                          {new Date(item.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteHistoryItem(item.id)}
                      className="mt-2 self-end text-[11px] text-zinc-500 hover:text-red-400"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Input Panel */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="claim-input"
              className="text-xs font-semibold tracking-wider uppercase text-zinc-400"
            >
              Source Text
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-zinc-500">Try a sample:</span>
              {SAMPLE_PASSAGES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setInputText(sample.text);
                    setError(null);
                  }}
                  className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-white/30 hover:text-white"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            id="claim-input"
            rows={5}
            maxLength={MAX_CHARS}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Paste an article excerpt, speech transcript, or social media post to detect check-worthy factual claims..."
            className="w-full resize-y rounded-xl border border-white/10 bg-black/70 p-4 text-sm leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-white/40 focus:outline-none"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-zinc-500">
              {inputText.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}{" "}
              characters
            </span>

            <div className="flex items-center gap-3">
              {inputText.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInputText("");
                    setError(null);
                  }}
                  className="rounded-lg px-3 py-2 text-xs text-zinc-400 transition hover:text-white"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={isLoading || inputText.trim().length < 10}
                onClick={handleAnalyze}
                className="rounded-lg bg-white px-5 py-2 text-xs font-semibold tracking-wide text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isLoading ? "Analyzing..." : "Detect Claims"}
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
              {error}
            </div>
          )}
        </section>

        {/* Results Dashboard */}
        {result && (
          <div className="space-y-6">
            {/* Summary Metrics */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  Sentences
                </p>
                <p className="mt-1 text-2xl font-semibold text-white">
                  {result.summary.total_sentences}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  Factual Claims
                </p>
                <p className="mt-1 text-2xl font-semibold text-yellow-300">
                  {result.summary.factual_claims_count}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  High Priority (70+)
                </p>
                <p className="mt-1 text-2xl font-semibold text-red-400">
                  {result.summary.high_priority_count}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  Claim Density
                </p>
                <p className="mt-1 text-2xl font-semibold text-white">
                  {claimDensity}%
                </p>
              </div>
            </section>

            {/* Split View: Interactive Reader + Filterable Breakdown */}
            <section className="grid gap-6 lg:grid-cols-12">
              {/* Left: Highlighted Reader */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-md lg:col-span-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold tracking-wider uppercase text-zinc-400">
                    Interactive Reader
                  </h2>
                  <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-red-500" />
                      High Claim
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-yellow-400" />
                      Claim
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-zinc-400" />
                      Opinion
                    </span>
                  </div>
                </div>

                <p className="text-sm leading-8">
                  {result.sentences.map((s) => (
                    <span key={s.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(s.id)}
                        className={`inline cursor-pointer rounded px-1 py-0.5 text-left transition ${getHighlightClasses(
                          s,
                          selectedId === s.id
                        )}`}
                      >
                        {s.text}
                      </button>{" "}
                    </span>
                  ))}
                </p>
                <p className="mt-4 text-[11px] text-zinc-500">
                  Click any highlighted sentence to focus its breakdown card.
                </p>
              </div>

              {/* Right: Filters, Export & Cards */}
              <div className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-md lg:col-span-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xs font-semibold tracking-wider uppercase text-zinc-400">
                    Claim Breakdown ({filteredSentences.length})
                  </h2>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => exportAsJSON(result, analyzedText)}
                      className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-white/15"
                    >
                      Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAsCSV(result)}
                      className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-white/15"
                    >
                      Export CSV
                    </button>
                  </div>
                </div>

                {/* Filter Controls */}
                <div className="mb-4 space-y-3 border-b border-white/10 pb-4">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["all", "All"],
                        ["factual_claim", "Factual Claims"],
                        ["opinion", "Opinions"],
                        ["non_claim", "Non-Claims"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setCategoryFilter(value)}
                        className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                          categoryFilter === value
                            ? "bg-white text-black"
                            : "border border-white/10 bg-black/50 text-zinc-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3">
                    <label
                      htmlFor="min-score"
                      className="text-xs text-zinc-400"
                    >
                      Min Score: <strong className="text-white">{minScore}</strong>
                    </label>
                    <input
                      id="min-score"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={minScore}
                      onChange={(e) => setMinScore(Number(e.target.value))}
                      className="h-1.5 flex-1 cursor-pointer accent-white"
                    />
                  </div>
                </div>

                {/* Sentence Cards */}
                <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
                  {filteredSentences.length === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-500">
                      No sentences match your current filters.
                    </p>
                  ) : (
                    filteredSentences.map((s) => {
                      const isSelected = selectedId === s.id;
                      return (
                        <article
                          key={s.id}
                          onClick={() => setSelectedId(s.id)}
                          className={`cursor-pointer rounded-xl border p-4 transition ${
                            isSelected
                              ? "border-white/50 bg-white/[0.08]"
                              : "border-white/10 bg-black/60 hover:border-white/25"
                          }`}
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${getBadgeClasses(
                                s
                              )}`}
                            >
                              {formatCategory(s.category)}
                            </span>
                            <span className="text-xs font-semibold tabular-nums text-zinc-200">
                              Score: {s.check_worthiness}/100
                            </span>
                          </div>

                          <p className="text-sm text-white">{s.text}</p>
                          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                            {s.reason}
                          </p>

                          {/* Score Progress Bar */}
                          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className={`h-full rounded-full ${
                                s.check_worthiness >= 70
                                  ? "bg-red-500"
                                  : s.check_worthiness >= 30
                                  ? "bg-yellow-400"
                                  : "bg-zinc-500"
                              }`}
                              style={{ width: `${s.check_worthiness}%` }}
                            />
                          </div>

                          {s.verification_query && (
                            <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                              <span className="truncate pr-2 text-[11px] text-zinc-500">
                                Query: &ldquo;{s.verification_query}&rdquo;
                              </span>
                              <a
                                href={`https://www.google.com/search?q=${encodeURIComponent(
                                  s.verification_query
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="shrink-0 text-[11px] font-medium text-white underline underline-offset-4 hover:text-yellow-300"
                              >
                                Verify ↗
                              </a>
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}