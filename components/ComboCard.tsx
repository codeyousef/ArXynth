"use client";

import { BookmarkPlus, Download, ExternalLink, ShieldAlert } from "lucide-react";
import type { ComboRecord } from "@/lib/types";
import { formatComboMarkdown } from "@/lib/markdownExport";

interface ComboCardProps {
  combo: ComboRecord;
  rankIndex: number;
  ideaPrompt: string;
  isWatched: boolean;
  onInspectNovelty: (combo: ComboRecord) => void;
  onSaveWatch: (combo: ComboRecord) => void;
}

export default function ComboCard({
  combo,
  rankIndex,
  ideaPrompt,
  isWatched,
  onInspectNovelty,
  onSaveWatch,
}: ComboCardProps) {
  const handleExportMarkdown = () => {
    const md = formatComboMarkdown(combo, ideaPrompt);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${combo.id}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const riskColor =
    combo.noveltyReport.residualRisk === "low"
      ? "text-[#60A5FA]"
      : combo.noveltyReport.residualRisk === "medium"
        ? "text-amber-300"
        : "text-[#F87171]";

  return (
    <article className="rounded-md border border-[#1E2942] bg-[#0D1322] overflow-hidden">
      {/* Header Row */}
      <div className="px-6 py-5 border-b border-[#1E2942] flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-400">
            <span className="text-slate-200 font-semibold">Lead 0{rankIndex + 1}</span>
            <span aria-hidden="true">·</span>
            <span>Whole Cosine {combo.wholePaperCosine.toFixed(2)} (Goldilocks 0.35–0.75)</span>
            <span aria-hidden="true">·</span>
            <span>Mech→Lim {combo.mechLimSimilarity.toFixed(2)}</span>
            <span aria-hidden="true">·</span>
            <span>{combo.citationDisjoint ? "Citation-Disjoint" : "Shared Citations"}</span>
            <span aria-hidden="true">·</span>
            <span className={riskColor}>
              Residual Risk: {combo.noveltyReport.residualRisk.toUpperCase()}
            </span>
          </div>
          <h3 className="font-display text-xl font-semibold text-white leading-snug">
            {combo.title}
          </h3>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 pt-1">
            <span>
              <strong className="text-[#60A5FA]">Paper A (Mechanism):</strong>{" "}
              {combo.paperAUrl ? (
                <a
                  href={combo.paperAUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-slate-600 hover:decoration-[#60A5FA] hover:text-white inline-flex items-center gap-1"
                >
                  {combo.paperATitle}
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ) : (
                combo.paperATitle
              )}
            </span>
            <span aria-hidden="true" className="text-slate-600">/</span>
            <span>
              <strong className="text-[#F87171]">Paper B (Limitation):</strong>{" "}
              {combo.paperBUrl ? (
                <a
                  href={combo.paperBUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-slate-600 hover:decoration-[#F87171] hover:text-white inline-flex items-center gap-1"
                >
                  {combo.paperBTitle}
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ) : (
                combo.paperBTitle
              )}
            </span>
          </div>
        </div>

        {/* Rubric Total Readout */}
        <div className="shrink-0 lg:text-right">
          <div className="text-xs font-mono text-slate-400">Rubric Score</div>
          <div className="text-3xl font-mono font-bold tabular-nums text-white leading-none mt-1">
            {combo.rubric.total}
            <span className="text-sm font-normal text-slate-400 ml-1">/100</span>
          </div>
          <div className="mt-1 text-xs font-mono text-slate-400">
            Adversary: {combo.adversary.verdict}
            {combo.adversary.trivialityRisk === "medium" ? " (med triviality)" : ""}
          </div>
        </div>
      </div>

      {/* Verbatim Evidence Quotes (Side-by-Side) */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1E2942] bg-[#090D18] border-b border-[#1E2942]">
        <div className="px-6 py-4">
          <div className="text-xs font-mono text-[#60A5FA] mb-1.5">
            Mechanism Evidence Quote — Paper A ({combo.paperAId})
          </div>
          <blockquote className="text-sm text-slate-200 leading-relaxed">
            &ldquo;{combo.mechanismQuoteA}&rdquo;
          </blockquote>
        </div>
        <div className="px-6 py-4">
          <div className="text-xs font-mono text-[#F87171] mb-1.5">
            Stated Limitation Quote — Paper B ({combo.paperBId})
          </div>
          <blockquote className="text-sm text-slate-200 leading-relaxed">
            &ldquo;{combo.limitationQuoteB}&rdquo;
          </blockquote>
        </div>
      </div>

      {/* Core Hypothesis & Testability Grid */}
      <div className="px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div>
            <h4 className="text-xs font-mono text-slate-400 mb-1">Hypothesis</h4>
            <p className="text-sm text-slate-100 leading-relaxed">{combo.hypothesis}</p>
          </div>
          <div>
            <h4 className="text-xs font-mono text-slate-400 mb-1">Why Authors Missed It</h4>
            <p className="text-sm text-slate-300 leading-relaxed">{combo.whyAuthorsMissedIt}</p>
          </div>
          <div>
            <h4 className="text-xs font-mono text-slate-400 mb-1">Experiment Skeleton</h4>
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-300 leading-relaxed">
              {combo.experimentSkeleton}
            </pre>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4 lg:border-l lg:border-[#1E2942] lg:pl-6">
          <div>
            <h4 className="text-xs font-mono text-[#60A5FA] mb-1">Predicted Upside (Bounded)</h4>
            <p className="text-sm text-slate-100 leading-relaxed">{combo.predictedUpside}</p>
          </div>
          <div>
            <h4 className="text-xs font-mono text-slate-400 mb-1">Cheapest Decisive Test (&lt;= 1 Day)</h4>
            <p className="text-sm text-slate-200 leading-relaxed">{combo.cheapestDecisiveTest}</p>
          </div>
          <div>
            <h4 className="text-xs font-mono text-[#F87171] mb-1">Numeric Kill Criteria</h4>
            <p className="text-sm text-red-200 leading-relaxed">{combo.killCriteria}</p>
          </div>

          {/* Rubric Component Breakdown */}
          <div className="pt-3 border-t border-[#1E2942]">
            <div className="text-xs font-mono text-slate-400 mb-2">Deterministic Rubric Breakdown</div>
            <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-xs font-mono tabular-nums">
              <div>
                <dt className="text-slate-500">Fit</dt>
                <dd className="text-slate-100">{combo.rubric.fit}/25</dd>
              </div>
              <div>
                <dt className="text-slate-500">Testability</dt>
                <dd className="text-slate-100">{combo.rubric.testability}/20</dd>
              </div>
              <div>
                <dt className="text-slate-500">Novelty Surv.</dt>
                <dd className="text-slate-100">{combo.rubric.noveltySurvival}/20</dd>
              </div>
              <div>
                <dt className="text-slate-500">Goldilocks</dt>
                <dd className="text-slate-100">{combo.rubric.goldilocks}/15</dd>
              </div>
              <div>
                <dt className="text-slate-500">Disjointness</dt>
                <dd className="text-slate-100">{combo.rubric.disjointness}/10</dd>
              </div>
              <div>
                <dt className="text-slate-500">Upside</dt>
                <dd className="text-slate-100">{combo.rubric.upside}/10</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="px-6 py-3.5 border-t border-[#1E2942] bg-[#090D18] flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400 max-w-xl">
          {combo.noveltyReport.statusStatement}
        </p>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onInspectNovelty(combo)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#172554] hover:bg-[#1E3A8A] border border-[#2563EB]/50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Inspect Novelty &amp; Adversary</span>
          </button>

          <button
            type="button"
            onClick={() => onSaveWatch(combo)}
            disabled={isWatched}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#12192B] hover:bg-[#1A243D] disabled:opacity-60 border border-[#243252] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-[#60A5FA]" />
            <span>{isWatched ? "Saved to Watch" : "Watch This Lead"}</span>
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#12192B] hover:bg-[#1A243D] border border-[#243252] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Markdown</span>
          </button>
        </div>
      </div>
    </article>
  );
}
