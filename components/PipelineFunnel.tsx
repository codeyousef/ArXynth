"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { ComboRecord, FunnelStats, SourceStatusSummary } from "@/lib/types";

interface PipelineFunnelProps {
  funnel: FunnelStats;
  sourceStatus: SourceStatusSummary;
  expandedQueries: string[];
  killedCombos: ComboRecord[];
}

export default function PipelineFunnel({
  funnel,
  sourceStatus,
  expandedQueries,
  killedCombos,
}: PipelineFunnelProps) {
  const [showKilled, setShowKilled] = useState(false);

  const stages = [
    { label: "Papers Retrieved", value: funnel.papersAfterDedupe, sub: `${funnel.queriesExpanded} queries` },
    { label: "Facets Cached", value: funnel.facetsExtracted, sub: `${funnel.facetsDropped} dropped` },
    { label: "Goldilocks Pairs", value: funnel.goldilocksPairs, sub: `of ${funnel.candidatePairsEvaluated} pairs` },
    { label: "Killed by Gates", value: funnel.killedCount, sub: "trivial / untestable" },
    { label: "Shipped Leads", value: funnel.shippedCount, sub: "score > 65 / max 3" },
  ];

  return (
    <section className="border-b border-[#1E2942] bg-[#07090F]">
      <div className="mx-auto max-w-[1360px] px-6 py-6 space-y-5">
        {/* Funnel KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-[#1E2942] border border-[#1E2942] rounded-md overflow-hidden">
          {stages.map((st, idx) => (
            <div key={st.label} className="bg-[#0D1322] px-4 py-3.5">
              <div className="text-xs text-slate-400">{st.label}</div>
              <div
                className={`mt-1 text-2xl font-mono font-semibold tabular-nums ${
                  idx === 4
                    ? "text-white"
                    : idx === 3
                      ? "text-[#F87171]"
                      : "text-slate-100"
                }`}
              >
                {st.value}
              </div>
              <div className="mt-0.5 text-xs font-mono text-slate-500">{st.sub}</div>
            </div>
          ))}
        </div>

        {/* Source Status & Budget Summary (clean unboxed text metadata) */}
        <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-slate-300 font-medium">Sources:</span>
            <span className="font-mono tabular-nums">
              arXiv:{" "}
              <strong className={sourceStatus.arxiv.status === "ok" ? "text-[#60A5FA]" : "text-[#F87171]"}>
                {sourceStatus.arxiv.status === "ok" ? `OK (${sourceStatus.arxiv.count})` : sourceStatus.arxiv.status}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Semantic Scholar:{" "}
              <strong
                className={
                  sourceStatus.semanticScholar.status === "ok" ? "text-[#60A5FA]" : "text-amber-400"
                }
              >
                {sourceStatus.semanticScholar.status === "rate_limited_429"
                  ? "429 Fallback"
                  : sourceStatus.semanticScholar.status === "ok"
                    ? `OK (${sourceStatus.semanticScholar.count})`
                    : sourceStatus.semanticScholar.status}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              OpenAlex:{" "}
              <strong
                className={sourceStatus.openAlex.status === "ok" ? "text-[#60A5FA]" : "text-amber-400"}
              >
                {sourceStatus.openAlex.status === "rate_limited_429"
                  ? "429 Fallback"
                  : sourceStatus.openAlex.status === "ok"
                    ? `OK (${sourceStatus.openAlex.count})`
                    : sourceStatus.openAlex.status}
              </strong>
            </span>
            {sourceStatus.degradedToArxivOnly && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300">Graceful arXiv-only mode active</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
            <span>{funnel.fromCache ? "Source: Precomputed / Cached" : "Source: Live Gemini Run"}</span>
            <span aria-hidden="true">·</span>
            <span>Flash calls: {funnel.flashCallsUsed}/6</span>
            <span aria-hidden="true">·</span>
            <span>Lite calls: {funnel.liteCallsUsed}</span>
            <span aria-hidden="true">·</span>
            <span>Embeds: {funnel.embedCallsUsed}</span>
          </div>
        </div>

        {funnel.fallbackNotice && (
          <p className="text-xs text-slate-300 border-t border-[#1E2942] pt-3">
            {funnel.fallbackNotice}
          </p>
        )}

        {expandedQueries.length > 0 && (
          <div className="text-xs text-slate-400 border-t border-[#1E2942] pt-3">
            <span className="text-slate-300 font-medium mr-2">Expanded queries:</span>
            <span>{expandedQueries.join("  /  ")}</span>
          </div>
        )}

        {/* Killed Combos Ledger */}
        {killedCombos.length > 0 && (
          <div className="border-t border-[#1E2942] pt-3">
            <button
              type="button"
              onClick={() => setShowKilled((v) => !v)}
              aria-expanded={showKilled}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#F87171] hover:text-red-300 transition-colors cursor-pointer"
            >
              <span>
                Inspect {killedCombos.length} candidate(s) killed by triviality / testability hard gates
              </span>
              {showKilled ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            {showKilled && (
              <div className="mt-3 divide-y divide-[#1E2942] border border-[#3F1D24] bg-[#140B10] rounded-md">
                {killedCombos.map((kc) => (
                  <div key={kc.id} className="px-4 py-3 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-100">{kc.title}</h4>
                      <span className="text-xs font-mono tabular-nums text-[#F87171]">
                        Killed · Rubric {kc.rubric.total}/100 · Cosine {kc.wholePaperCosine.toFixed(2)}
                      </span>
                    </div>
                    <ul className="space-y-1 text-xs text-red-200/90">
                      {kc.killReasons.map((reason, i) => (
                        <li key={i}>— {reason}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
