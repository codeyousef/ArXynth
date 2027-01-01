"use client";

import { useState } from "react";
import { Calendar, ExternalLink } from "lucide-react";
import type { BacktestData } from "@/lib/types";

interface BacktestPanelProps {
  backtest: BacktestData;
}

export default function BacktestPanel({ backtest }: BacktestPanelProps) {
  const [phase, setPhase] = useState<"hidden" | "unhidden">("hidden");

  return (
    <section className="mx-auto max-w-[1360px] px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1E2942] pb-6">
        <div className="max-w-3xl">
          <p className="text-xs font-mono text-[#60A5FA] mb-1.5">
            Temporal Holdout Validation · Real Verified arXiv Dates · Zero Fabricated Results
          </p>
          <h2 className="font-display text-2xl font-bold text-white">{backtest.title}</h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Proof of pipeline recall and novelty guard precision: we hide a real landmark 3D generation
            paper (<code className="font-mono text-xs text-slate-100">arXiv:{backtest.heldOutPaper.arxivId}</code>,{" "}
            published {backtest.heldOutPaper.publishedDate}) behind a strict temporal cutoff ({backtest.cutoffDate}),
            verify the earlier-paper pipeline ranks the exact bridge #1, then unhide the paper to verify
            the novelty &amp; watch engine flags <strong className="text-amber-300">already-done</strong>.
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
            <span className="text-[#60A5FA]">Paper A (Mechanism) · arXiv:{backtest.sourcePaperA.arxivId}</span>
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
            <span className="text-[#F87171]">Paper B (Limitation) · arXiv:{backtest.sourcePaperB.arxivId}</span>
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
            <strong className="text-slate-200">Why the deterministic rubric ranked it #1:</strong>{" "}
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
