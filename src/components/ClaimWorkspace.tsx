"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  AnalysisResult,
  SentenceAnalysis,
  VerifyResult,
} from "@/lib/schema";
import { exportAsCSV, exportAsJSON } from "@/lib/export";
import { SAMPLE_PASSAGES } from "@/lib/samples";

type CategoryFilter = "all" | "factual_claim" | "opinion" | "non_claim";
type ThemeMode = "dark" | "light";

interface HistoryEntry {
  id: string;
  timestamp: string;
  preview: string;
  sourceText: string;
  result: AnalysisResult;
}

const STORAGE_KEY = "claim_detector_history_v1";
const THEME_KEY = "claim_detector_theme_v1";
const MAX_CHARS = 5000;
const MAX_HISTORY = 15;

export default function ClaimWorkspace() {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [inputText, setInputText] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [analyzedText, setAnalyzedText] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [minScore, setMinScore] = useState(0);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [verifications, setVerifications] = useState<
    Record<number, VerifyResult>
  >({});
  const [verifyingIds, setVerifyingIds] = useState<Record<number, boolean>>({});
  const [verifyErrors, setVerifyErrors] = useState<Record<number, string>>({});

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // Sync saved theme and history on mount
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(THEME_KEY) as ThemeMode | null;
      const initialTheme: ThemeMode = savedTheme === "light" ? "light" : "dark";
      setTheme(initialTheme);
      document.documentElement.classList.toggle("dark", initialTheme === "dark");

      const savedHistory = localStorage.getItem(STORAGE_KEY);
      if (savedHistory) {
        setHistory(JSON.parse(savedHistory));
      }
    } catch {
      document.documentElement.classList.add("dark");
    }
  }, []);

  const switchTheme = (next: ThemeMode) => {
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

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
    setVerifications({});
    setVerifyingIds({});
    setVerifyErrors({});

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

  const handleVerifyClaim = async (s: SentenceAnalysis) => {
    setVerifyingIds((prev) => ({ ...prev, [s.id]: true }));
    setVerifyErrors((prev) => {
      const copy = { ...prev };
      delete copy[s.id];
      return copy;
    });

    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claim: s.text,
          query: s.verification_query || s.text,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setVerifyErrors((prev) => ({
          ...prev,
          [s.id]: data.error || "Verification failed.",
        }));
        return;
      }

      setVerifications((prev) => ({
        ...prev,
        [s.id]: data as VerifyResult,
      }));
    } catch {
      setVerifyErrors((prev) => ({
        ...prev,
        [s.id]: "Network error while verifying claim.",
      }));
    } finally {
      setVerifyingIds((prev) => ({ ...prev, [s.id]: false }));
    }
  };

  const loadFromHistory = (entry: HistoryEntry) => {
    setInputText(entry.sourceText);
    setAnalyzedText(entry.sourceText);
    setResult(entry.result);
    setSelectedId(null);
    setVerifications({});
    setVerifyingIds({});
    setVerifyErrors({});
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
    const ring = isSelected ? "ring-2 ring-black/70 dark:ring-white/80" : "";
    if (s.category === "factual_claim" && s.check_worthiness >= 70) {
      return `bg-red-500/15 dark:bg-red-500/25 border-b-2 border-red-600 dark:border-red-500 text-zinc-950 dark:text-white hover:bg-red-500/25 dark:hover:bg-red-500/35 ${ring}`;
    }
    if (s.category === "factual_claim") {
      return `bg-amber-400/25 dark:bg-yellow-400/20 border-b-2 border-amber-500 dark:border-yellow-400 text-zinc-950 dark:text-zinc-100 hover:bg-amber-400/35 dark:hover:bg-yellow-400/30 ${ring}`;
    }
    if (s.category === "opinion") {
      return `bg-black/[0.06] dark:bg-white/10 border-b border-zinc-400 text-zinc-900 dark:text-zinc-200 hover:bg-black/10 dark:hover:bg-white/15 ${ring}`;
    }
    return `text-zinc-600 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5 ${ring}`;
  };

  const getBadgeClasses = (s: SentenceAnalysis) => {
    if (s.category === "factual_claim" && s.check_worthiness >= 70) {
      return "bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-300 border border-red-500/35";
    }
    if (s.category === "factual_claim") {
      return "bg-amber-400/20 text-amber-800 dark:bg-yellow-400/15 dark:text-yellow-200 border border-amber-500/40 dark:border-yellow-400/40";
    }
    if (s.category === "opinion") {
      return "bg-black/[0.06] text-zinc-700 dark:bg-white/10 dark:text-zinc-200 border border-black/15 dark:border-white/20";
    }
    return "bg-zinc-200/80 text-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-400 border border-zinc-300 dark:border-zinc-700";
  };

  const getVerdictStyle = (verdict: VerifyResult["verdict"]) => {
    if (verdict === "supported") {
      return {
        label: "Supported",
        badge:
          "bg-emerald-500/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-500/40",
      };
    }
    if (verdict === "refuted") {
      return {
        label: "Refuted",
        badge:
          "bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-300 border border-red-500/40",
      };
    }
    if (verdict === "misleading") {
      return {
        label: "Misleading",
        badge:
          "bg-amber-400/20 text-amber-800 dark:bg-yellow-400/20 dark:text-yellow-200 border border-amber-500/40 dark:border-yellow-400/40",
      };
    }
    return {
      label: "Unverifiable",
      badge:
        "bg-zinc-200 text-zinc-700 dark:bg-zinc-700/60 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-600",
    };
  };

  const formatCategory = (cat: SentenceAnalysis["category"]) => {
    if (cat === "factual_claim") return "Factual Claim";
    if (cat === "opinion") return "Opinion";
    return "Non-Claim";
  };

  return (
    <div className="ambient-canvas min-h-screen text-zinc-900 transition-colors duration-300 selection:bg-black selection:text-white dark:text-zinc-100 dark:selection:bg-white dark:selection:text-black">
      {/* Sticky Frosted Header */}
      <header className="glass-header sticky top-0 z-20">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.65)]" />
            <h1 className="text-sm font-semibold tracking-widest uppercase text-zinc-950 dark:text-white">
              ClaimLens
            </h1>
            <span className="hidden text-xs text-zinc-500 dark:text-zinc-400 sm:inline">
              NLP Check-Worthiness Detector &amp; Verifier
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* White / Black Mode Toggle */}
            <div
              role="group"
              aria-label="Theme mode"
              className="flex items-center rounded-full border border-black/10 bg-black/[0.04] p-0.5 backdrop-blur-md dark:border-white/15 dark:bg-white/[0.06]"
            >
              <button
                type="button"
                onClick={() => switchTheme("light")}
                className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                  theme === "light"
                    ? "bg-white text-black shadow-sm"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                White
              </button>
              <button
                type="button"
                onClick={() => switchTheme("dark")}
                className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                  theme === "dark"
                    ? "bg-white text-black shadow-sm"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                }`}
              >
                Black
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              className="rounded-full border border-black/10 bg-white/60 px-3.5 py-1.5 text-xs font-medium text-zinc-800 backdrop-blur-md transition hover:bg-white/90 dark:border-white/15 dark:bg-white/[0.07] dark:text-zinc-200 dark:hover:bg-white/15"
            >
              History ({history.length})
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* History Drawer */}
        {showHistory && (
          <section className="glass-panel rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold tracking-wider uppercase text-zinc-500 dark:text-zinc-400">
                Recent Scans (Saved Locally)
              </h2>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => persistHistory([])}
                  className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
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
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="glass-subcard flex flex-col justify-between rounded-xl p-3.5 transition hover:border-black/25 dark:hover:border-white/25"
                  >
                    <button
                      type="button"
                      onClick={() => loadFromHistory(item)}
                      className="text-left"
                    >
                      <p className="line-clamp-2 text-xs text-zinc-800 dark:text-zinc-200">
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
                      className="mt-2 self-end text-[11px] text-zinc-500 hover:text-red-600 dark:hover:text-red-400"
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
        <section className="glass-panel rounded-2xl p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="claim-input"
              className="text-xs font-semibold tracking-wider uppercase text-zinc-500 dark:text-zinc-400"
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
                  className="rounded-full border border-black/10 bg-white/60 px-3 py-1 text-[11px] font-medium text-zinc-700 backdrop-blur-md transition hover:border-black/30 hover:text-black dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-300 dark:hover:border-white/35 dark:hover:text-white"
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
            className="w-full resize-y rounded-xl border border-black/10 bg-white/70 p-4 text-sm leading-relaxed text-zinc-900 placeholder-zinc-400 backdrop-blur-md focus:border-black/40 focus:outline-none dark:border-white/10 dark:bg-black/50 dark:text-zinc-100 dark:placeholder-zinc-600 dark:focus:border-white/40"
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
                  className="rounded-lg px-3 py-2 text-xs text-zinc-500 transition hover:text-black dark:text-zinc-400 dark:hover:text-white"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={isLoading || inputText.trim().length < 10}
                onClick={handleAnalyze}
                className="rounded-full bg-zinc-950 px-5 py-2 text-xs font-semibold tracking-wide text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
              >
                {isLoading ? "Analyzing..." : "Detect Claims"}
              </button>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
        </section>

        {/* Results Dashboard */}
        {result && (
          <div className="space-y-6">
            {/* Summary Metrics */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  Sentences
                </p>
                <p className="mt-1 text-2xl font-semibold text-zinc-950 dark:text-white">
                  {result.summary.total_sentences}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  Factual Claims
                </p>
                <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-yellow-300">
                  {result.summary.factual_claims_count}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  High Priority (70+)
                </p>
                <p className="mt-1 text-2xl font-semibold text-red-600 dark:text-red-400">
                  {result.summary.high_priority_count}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                  Claim Density
                </p>
                <p className="mt-1 text-2xl font-semibold text-zinc-950 dark:text-white">
                  {claimDensity}%
                </p>
              </div>
            </section>

            {/* Split View */}
            <section className="grid gap-6 lg:grid-cols-12">
              {/* Left: Highlighted Reader */}
              <div className="glass-panel rounded-2xl p-6 lg:col-span-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold tracking-wider uppercase text-zinc-500 dark:text-zinc-400">
                    Interactive Reader
                  </h2>
                  <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-red-500" />
                      High Claim
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-amber-500 dark:bg-yellow-400" />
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
                        className={`inline cursor-pointer rounded px-1.5 py-0.5 text-left transition ${getHighlightClasses(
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
              <div className="glass-panel flex flex-col rounded-2xl p-6 lg:col-span-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xs font-semibold tracking-wider uppercase text-zinc-500 dark:text-zinc-400">
                    Claim Breakdown ({filteredSentences.length})
                  </h2>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => exportAsJSON(result, analyzedText)}
                      className="rounded-full border border-black/10 bg-white/60 px-3 py-1 text-[11px] font-medium text-zinc-800 transition hover:bg-white dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/15"
                    >
                      Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAsCSV(result)}
                      className="rounded-full border border-black/10 bg-white/60 px-3 py-1 text-[11px] font-medium text-zinc-800 transition hover:bg-white dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/15"
                    >
                      Export CSV
                    </button>
                  </div>
                </div>

                {/* Filter Controls */}
                <div className="mb-4 space-y-3 border-b border-black/10 pb-4 dark:border-white/10">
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
                        className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                          categoryFilter === value
                            ? "bg-zinc-950 text-white dark:bg-white dark:text-black"
                            : "border border-black/10 bg-white/50 text-zinc-600 hover:text-black dark:border-white/10 dark:bg-black/40 dark:text-zinc-400 dark:hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3">
                    <label
                      htmlFor="min-score"
                      className="text-xs text-zinc-600 dark:text-zinc-400"
                    >
                      Min Score:{" "}
                      <strong className="text-zinc-950 dark:text-white">
                        {minScore}
                      </strong>
                    </label>
                    <input
                      id="min-score"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={minScore}
                      onChange={(e) => setMinScore(Number(e.target.value))}
                      className="h-1.5 flex-1 cursor-pointer accent-black dark:accent-white"
                    />
                  </div>
                </div>

                {/* Sentence Cards */}
                <div className="max-h-[560px] space-y-3 overflow-y-auto pr-1">
                  {filteredSentences.length === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-500">
                      No sentences match your current filters.
                    </p>
                  ) : (
                    filteredSentences.map((s) => {
                      const isSelected = selectedId === s.id;
                      const verification = verifications[s.id];
                      const isVerifying = verifyingIds[s.id];
                      const verifyError = verifyErrors[s.id];

                      return (
                        <article
                          key={s.id}
                          onClick={() => setSelectedId(s.id)}
                          className={`glass-subcard cursor-pointer rounded-xl p-4 transition ${
                            isSelected
                              ? "border-black/45 ring-1 ring-black/20 dark:border-white/50 dark:ring-white/25"
                              : "hover:border-black/25 dark:hover:border-white/25"
                          }`}
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getBadgeClasses(
                                s
                              )}`}
                            >
                              {formatCategory(s.category)}
                            </span>
                            <span className="text-xs font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                              Score: {s.check_worthiness}/100
                            </span>
                          </div>

                          <p className="text-sm text-zinc-950 dark:text-white">
                            {s.text}
                          </p>
                          <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {s.reason}
                          </p>

                          {/* Score Bar */}
                          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-black/10 dark:bg-zinc-800">
                            <div
                              className={`h-full rounded-full ${
                                s.check_worthiness >= 70
                                  ? "bg-red-500"
                                  : s.check_worthiness >= 30
                                  ? "bg-amber-500 dark:bg-yellow-400"
                                  : "bg-zinc-500"
                              }`}
                              style={{ width: `${s.check_worthiness}%` }}
                            />
                          </div>

                          {/* Actions for Factual Claims */}
                          {s.category === "factual_claim" && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-3 dark:border-white/10">
                              <button
                                type="button"
                                disabled={isVerifying}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleVerifyClaim(s);
                                }}
                                className="rounded-full bg-zinc-950 px-3.5 py-1 text-[11px] font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
                              >
                                {isVerifying
                                  ? "Searching web..."
                                  : verification
                                  ? "Re-check Veracity"
                                  : "Check Veracity"}
                              </button>

                              {s.verification_query && (
                                <a
                                  href={`https://www.google.com/search?q=${encodeURIComponent(
                                    s.verification_query
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-[11px] font-medium text-zinc-600 underline underline-offset-4 hover:text-black dark:text-zinc-300 dark:hover:text-white"
                                >
                                  Google Search ↗
                                </a>
                              )}
                            </div>
                          )}

                          {/* Verification Error */}
                          {verifyError && (
                            <div className="mt-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-300">
                              {verifyError}
                            </div>
                          )}

                          {/* Live Verification Verdict */}
                          {verification && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-3 rounded-xl border border-black/10 bg-white/70 p-3 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.04]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    getVerdictStyle(verification.verdict).badge
                                  }`}
                                >
                                  Verdict:{" "}
                                  {getVerdictStyle(verification.verdict).label}
                                </span>
                                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                  Confidence: {verification.confidence}%
                                </span>
                              </div>

                              <p className="mt-2 text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                                {verification.explanation}
                              </p>

                              {verification.sources.length > 0 && (
                                <div className="mt-2.5 space-y-1 border-t border-black/10 pt-2 dark:border-white/10">
                                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                    Sources
                                  </p>
                                  {verification.sources.map((src, idx) => (
                                    <a
                                      key={idx}
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="block truncate text-[11px] text-zinc-700 underline underline-offset-2 hover:text-black dark:text-zinc-300 dark:hover:text-yellow-300"
                                    >
                                      {src.title} ↗
                                    </a>
                                  ))}
                                </div>
                              )}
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