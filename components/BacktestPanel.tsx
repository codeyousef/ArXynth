"use client";

import { useState } from "react";
import { Calendar, ExternalLink, GitCompareArrows } from "lucide-react";
import type { BacktestData } from "@/lib/types";

interface BacktestPanelProps {
  backtests: BacktestData[];
}

export default function BacktestPanel({ backtests }: BacktestPanelProps) {
  const [selectedId, setSelectedId] = useState<string>(backtests[0]?.id || "");
  const [phase, setPhase] = useState<"hidden" | "unhidden">("hidden");

  const backtest = backtests.find((b) => b.id === selectedId) || backtests[0];
  if (!backtest) return null;

  return (
    <section className="mx-auto max-w-[1360px] px-6 py-8 space-y-6">
      {/* Domain Backtest Selector */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-mono text-[#60A5FA]">
            Multi-Domain Temporal Holdout Validation · {backtests.length} Real arXiv Backtests · Zero Fabricated Results
          </p>
          <span className="text-xs font-mono text-slate-400">
            Passed: {backtests.filter((b) => b.status === "pass").length}/{backtests.length}
          </span>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
          role="tablist"
          aria-label="Verified domain backtests"
        >
          {backtests.map((bt) => {
            const active = bt.id === backtest.id;
            return (
              <button
                key={bt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedId(bt.id);
                  setPhase("hidden");
                }}
                className={`text-left px-4 py-3 rounded-md border transition-colors cursor-pointer ${
                  active
                    ? "bg-[#15203A] border-[#3B82F6] text-white"
                    : "bg-[#0D1322] border-[#1E2942] text-slate-300 hover:border-slate-600"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-[#60A5FA]">{bt.domainLabel}</span>
                  <span
                    className={`font-semibold uppercase ${
                      bt.status === "pass" ? "text-emerald-400" : "text-[#F87171]"
                    }`}
                  >
                    {bt.status}
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-white line-clamp-1">
                  {bt.heldOutPaper.title.split(":")[0]} ({bt.heldOutPaper.arxivId})
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>Cutoff {bt.cutoffDate}</span>
                  {bt.isCrossDomainBridge && (
                    <span className="text-[#F87171]">Cross-Dom</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Backtest Header + Cutoff Toggle */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1E2942] pb-6">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 mb-1.5 text-xs font-mono">
            <span className="text-[#60A5FA]">{backtest.domainLabel}</span>
            {backtest.isCrossDomainBridge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#DC2626]/60 bg-[#3B1219] text-red-100">
                <GitCompareArrows className="h-3 w-3" />
                <span>Cross-Domain Rediscovery</span>
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded border font-semibold uppercase ${
                backtest.status === "pass"
                  ? "border-emerald-700/60 bg-emerald-950/50 text-emerald-300"
                  : "border-red-700/60 bg-red-950/50 text-red-300"
              }`}
            >
              Backtest: {backtest.status}
            </span>
          </div>
          <h2 className="font-display text-2xl font-bold text-white">{backtest.title}</h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Holdout validation: hide real published paper{" "}
            <code className="font-mono text-xs text-slate-100">arXiv:{backtest.heldOutPaper.arxivId}</code>{" "}
            (published {backtest.heldOutPaper.publishedDate}) behind cutoff {backtest.cutoffDate},
            evaluate the earlier-paper bridge under our deterministic Goldilocks + rubric gates, then
            unhide the paper to verify the novelty &amp; watch engine flags{" "}
            <strong className="text-amber-300">already-done</strong>.
          </p>
        </div>

        {/* Phase Toggle Control */}
        <div
          role="group"
          aria-label="Backtest temporal cutoff toggle"
          className="inline-flex items-center p-1 bg-[#0D1322] border border-[#1E2942] rounded-md shrink-0"
        >
          <button
            type="button"
            onClick={() => setPhase("hidden")}
            className={`px-3.5 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
              phase === "hidden"
                ? "bg-[#1D4ED8] text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            1. Cutoff {backtest.cutoffDate} (Hidden)
          </button>
          <button
            type="button"
            onClick={() => setPhase("unhidden")}
            className={`px-3.5 py-2 text-xs font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ${
              phase === "unhidden"
                ? "bg-[#B91C1C] text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            2. Unhide {backtest.heldOutPaper.publishedDate} (Already-Done)
          </button>
        </div>
      </div>

      {/* Earlier Source Papers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <article className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-[#60A5FA]">
              Paper A ({backtest.sourcePaperA.domainLabel || "Mechanism"}) · arXiv:{backtest.sourcePaperA.arxivId}
            </span>
            <span className="text-slate-400 inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {backtest.sourcePaperA.publishedDate}
            </span>
          </div>
          <a
            href={backtest.sourcePaperA.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-display text-base font-semibold text-white hover:text-[#60A5FA] inline-flex items-center gap-1.5"
          >
            {backtest.sourcePaperA.title}
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
          <blockquote className="rounded border border-[#1E2942] bg-[#07090F] p-3.5 text-xs text-slate-200 leading-relaxed">
            &ldquo;{backtest.sourcePaperA.mechanismQuote}&rdquo;
          </blockquote>
        </article>

        <article className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-[#F87171]">
              Paper B ({backtest.sourcePaperB.domainLabel || "Limitation"}) · arXiv:{backtest.sourcePaperB.arxivId}
            </span>
            <span className="text-slate-400 inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {backtest.sourcePaperB.publishedDate}
            </span>
          </div>
          <a
            href={backtest.sourcePaperB.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-display text-base font-semibold text-white hover:text-[#F87171] inline-flex items-center gap-1.5"
          >
            {backtest.sourcePaperB.title}
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
          <blockquote className="rounded border border-[#1E2942] bg-[#07090F] p-3.5 text-xs text-slate-200 leading-relaxed">
            &ldquo;{backtest.sourcePaperB.limitationQuote}&rdquo;
          </blockquote>
        </article>
      </div>

      {/* Temporal Outcome Card */}
      {phase === "hidden" ? (
        <div className="rounded-md border border-[#1E3A5F] bg-[#0C172B] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono text-[#60A5FA]">
                PRE-RELEASE OUTPUT · Corpus Cutoff {backtest.cutoffDate} ({backtest.preReleaseRun.corpusSize} papers)
              </div>
              <h3 className="font-display text-xl font-bold text-white mt-1">
                Ranked #{backtest.preReleaseRun.rankedPosition} Lead — Rubric {backtest.preReleaseRun.rubricScore}/100
              </h3>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-300">
              Whole Cosine {backtest.preReleaseRun.wholePaperCosine.toFixed(2)} · Mech→Lim{" "}
              {backtest.preReleaseRun.mechLimSimilarity.toFixed(2)} · Held-Out Paper Hidden
            </div>
          </div>

          <p className="text-sm text-slate-100 leading-relaxed">
            <strong className="text-white">Synthesized Hypothesis:</strong>{" "}
            {backtest.preReleaseRun.predictedHypothesis}
          </p>
          <p className="text-xs text-slate-300 leading-relaxed">
            <strong className="text-slate-200">Deterministic scoring rationale:</strong>{" "}
            {backtest.preReleaseRun.whyRankedHigh}
          </p>
          <div className="text-xs font-mono text-slate-400 pt-2 border-t border-[#1E3A5F]">
            Corpus window: {backtest.preReleaseRun.corpusDateRange}
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-[#991B1B] bg-[#1C0B10] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-mono text-amber-300">
                POST-RELEASE UNHIDE · Matched arXiv:{backtest.postReleaseUnhide.matchedArxivId} ({backtest.postReleaseUnhide.matchedDate})
              </div>
              <h3 className="font-display text-xl font-bold text-white mt-1">
                Novelty &amp; Watch Flag: ALREADY-DONE
              </h3>
            </div>
            <a
              href={backtest.heldOutPaper.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#60A5FA] hover:underline"
            >
              Verify on arXiv ({backtest.heldOutPaper.arxivId})
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="text-sm font-semibold text-white">{backtest.heldOutPaper.title}</div>

          <blockquote className="rounded border border-[#3F1D24] bg-[#0B0608] p-4 text-xs text-red-100 leading-relaxed">
            &ldquo;{backtest.postReleaseUnhide.evidenceQuote}&rdquo;
          </blockquote>

          <p className="text-xs text-slate-200 leading-relaxed">
            {backtest.postReleaseUnhide.explanation}
          </p>
        </div>
      )}
    </section>
  );
}
