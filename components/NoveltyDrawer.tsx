"use client";

import { useEffect } from "react";
import { ExternalLink, X } from "lucide-react";
import { filterRenderableCitations, isSafeExternalPaperUrl } from "@/lib/citations";
import type { ComboRecord } from "@/lib/types";

interface NoveltyDrawerProps {
  combo: ComboRecord | null;
  onClose: () => void;
}

export default function NoveltyDrawer({ combo, onClose }: NoveltyDrawerProps) {
  useEffect(() => {
    if (!combo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [combo, onClose]);

  if (!combo) return null;

  const { adversary, noveltyReport } = combo;
  const validatedCitations = filterRenderableCitations(adversary);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="novelty-drawer-title"
    >
      <div
        className="w-full max-w-2xl h-full overflow-y-auto bg-[#0B101D] border-l border-[#1E2942] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 px-6 py-5 bg-[#0B101D]/95 border-b border-[#1E2942]">
          <div>
            <div className="text-xs font-mono text-[#F87171]">
              Adversarial Review &amp; Prior-Art Audit · Checked {noveltyReport.checkedAsOfDate}
            </div>
            <h2 id="novelty-drawer-title" className="font-display text-lg font-bold text-white mt-1">
              {combo.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close novelty drawer"
            className="p-2 text-slate-400 hover:text-white rounded-md border border-[#1E2942] hover:border-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 py-6 space-y-6 text-sm">
          {/* Non-overclaiming status summary */}
          <div className="rounded-md border border-[#1E2942] bg-[#07090F] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-slate-400">Residual Prior-Art Risk</span>
              <span
                className={
                  noveltyReport.residualRisk === "low"
                    ? "text-[#60A5FA] font-semibold"
                    : noveltyReport.residualRisk === "medium"
                      ? "text-amber-300 font-semibold"
                      : "text-[#F87171] font-semibold"
                }
              >
                {noveltyReport.residualRisk.toUpperCase()}
              </span>
            </div>
            <p className="text-slate-200 leading-relaxed">{noveltyReport.statusStatement}</p>
          </div>

          {/* Separate Adversary Call Output */}
          <section className="space-y-3">
            <h3 className="font-display text-base font-semibold text-white">
              Adversary Kill Attempt
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-400">
              <span>Verdict: <strong className="text-slate-100">{adversary.verdict}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Triviality risk: <strong className="text-slate-100">{adversary.trivialityRisk}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Model: <strong className="text-slate-100">{adversary.modelUsed}</strong></span>
              <span aria-hidden="true">·</span>
              <span>
                Citations validated:{" "}
                <strong className={adversary.citationsValidated ? "text-[#60A5FA]" : "text-[#F87171]"}>
                  {adversary.citationsValidated ? "YES (retrieved pool only)" : "FAILED"}
                </strong>
              </span>
            </div>
            <p className="text-slate-300 leading-relaxed">{adversary.killAttemptSummary}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="rounded-md border border-[#3F1D24] bg-[#140B10] p-4">
                <div className="text-xs font-mono text-[#F87171] mb-1">Strongest Objection</div>
                <p className="text-xs text-red-100 leading-relaxed">{adversary.strongestObjection}</p>
              </div>
              <div className="rounded-md border border-[#1E3A5F] bg-[#0C172B] p-4">
                <div className="text-xs font-mono text-[#60A5FA] mb-1">Why Still Testable</div>
                <p className="text-xs text-blue-100 leading-relaxed">{adversary.whyStillTestable}</p>
              </div>
            </div>

            {validatedCitations.length > 0 ? (
              <div className="text-xs font-mono text-slate-400">
                Validated retrieved citations: {validatedCitations.join(", ")}
              </div>
            ) : !adversary.citationsValidated ? (
              <div className="text-xs font-mono text-[#F87171]">
                Citation validation failed — unvalidated citation IDs suppressed.
              </div>
            ) : null}
          </section>

          {/* Citation Graph Overlap Check */}
          <section className="space-y-2 border-t border-[#1E2942] pt-5">
            <h3 className="font-display text-base font-semibold text-white">
              Citation Disjointness Check
            </h3>
            <dl className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-md border border-[#1E2942] bg-[#07090F] p-3">
                <dt className="text-slate-400">Paper A cites B</dt>
                <dd className="mt-1 text-slate-100">
                  {noveltyReport.citationOverlapCheck.aCitesB ? "Yes" : "No"}
                </dd>
              </div>
              <div className="rounded-md border border-[#1E2942] bg-[#07090F] p-3">
                <dt className="text-slate-400">Paper B cites A</dt>
                <dd className="mt-1 text-slate-100">
                  {noveltyReport.citationOverlapCheck.bCitesA ? "Yes" : "No"}
                </dd>
              </div>
              <div className="rounded-md border border-[#1E2942] bg-[#07090F] p-3">
                <dt className="text-slate-400">Shared 3rd-Paper Refs</dt>
                <dd className="mt-1 text-slate-100">
                  {noveltyReport.citationOverlapCheck.sharedThirdPaperCount}
                </dd>
              </div>
            </dl>
          </section>

          {/* Novelty Searches Run */}
          <section className="space-y-2 border-t border-[#1E2942] pt-5">
            <h3 className="font-display text-base font-semibold text-white">
              Co-Occurrence Searches Run
            </h3>
            {noveltyReport.searchesRun.length === 0 ? (
              <p className="text-xs text-slate-400">No external co-occurrence queries logged for this lead.</p>
            ) : (
              <div className="divide-y divide-[#1E2942] border border-[#1E2942] rounded-md bg-[#07090F]">
                {noveltyReport.searchesRun.map((s, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-mono">
                    <span className="text-slate-200 truncate">{s.query}</span>
                    <span className="text-slate-400 shrink-0 tabular-nums">
                      {s.source} · {s.status === "ok" ? `${s.hitCount} hits` : s.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Closest Prior Art */}
          <section className="space-y-2 border-t border-[#1E2942] pt-5">
            <h3 className="font-display text-base font-semibold text-white">
              Closest Prior Art &amp; Why Not Same
            </h3>
            {noveltyReport.closestPriorArt.length === 0 ? (
              <p className="text-xs text-slate-400">
                No direct overlapping prior art retrieved in searched sources as of {noveltyReport.checkedAsOfDate}.
              </p>
            ) : (
              <div className="space-y-3">
                {noveltyReport.closestPriorArt.map((art) => {
                  const safeUrl = isSafeExternalPaperUrl(art.url) ? art.url : null;
                  return (
                    <div key={art.paperId} className="rounded-md border border-[#1E2942] bg-[#07090F] p-4 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-slate-100 hover:text-[#60A5FA] inline-flex items-center gap-1"
                          >
                            {art.title}
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          </a>
                        ) : (
                          <span className="font-medium text-slate-100">{art.title}</span>
                        )}
                        <span className="text-xs font-mono text-slate-400 shrink-0">{art.publishedDate}</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        <strong className="text-slate-200">Why not the same:</strong> {art.whyNotSame}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
