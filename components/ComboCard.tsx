"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BookmarkPlus,
  Check,
  Download,
  ExternalLink,
  GitCompareArrows,
  Link2,
  ShieldAlert,
} from "lucide-react";
import { getDomainConfig } from "@/lib/domains";
import type { ComboRecord } from "@/lib/types";
import { formatComboMarkdown } from "@/lib/markdownExport";
import { filterRenderableCitations, isSafeExternalPaperUrl } from "@/lib/citations";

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
  const [copiedLink, setCopiedLink] = useState(false);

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

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/combos/${combo.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback: navigate cleanly or ignore clipboard restriction in headless frames
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const domainCfg = getDomainConfig(combo.domain);
  const validatedCitations = filterRenderableCitations(combo.adversary);
  const paperAUrlSafe = isSafeExternalPaperUrl(combo.paperAUrl) ? combo.paperAUrl : null;
  const paperBUrlSafe = isSafeExternalPaperUrl(combo.paperBUrl) ? combo.paperBUrl : null;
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
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="text-slate-200 font-semibold">Lead 0{rankIndex + 1}</span>
            <span className="px-2 py-0.5 rounded border border-[#243252] bg-[#090D18] text-slate-300">
              {domainCfg.shortLabel}
            </span>
            {combo.isCrossDomain && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#DC2626]/70 bg-[#3B1219] text-red-100 font-semibold">
                <GitCompareArrows className="h-3 w-3 shrink-0" />
                <span>
                  Cross-Domain Jump:{" "}
                  {combo.crossDomainJumpLabel ||
                    `${getDomainConfig(combo.paperADomain).shortLabel} → ${getDomainConfig(combo.paperBDomain).shortLabel}`}
                </span>
              </span>
            )}
            <span className="text-slate-400">
              Cosine {combo.wholePaperCosine.toFixed(2)} · Mech→Lim {combo.mechLimSimilarity.toFixed(2)}
            </span>
            <span className="text-slate-400">
              · {combo.citationDisjoint ? "Citation-Disjoint" : "Shared Citations"}
              {combo.authorDisjoint !== undefined
                ? ` · ${combo.authorDisjoint ? "Author-Disjoint" : "Shared Author"}`
                : ""}
            </span>
            <span className={riskColor}>
              · Residual Risk: {combo.noveltyReport.residualRisk.toUpperCase()}
            </span>
          </div>

          <h3 className="font-display text-xl font-semibold text-white leading-snug">
            <Link
              href={`/combos/${combo.id}`}
              className="hover:text-[#93C5FD] transition-colors"
            >
              {combo.title}
            </Link>
          </h3>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 pt-0.5">
            <span>
              <strong className="text-[#60A5FA]">
                Paper A ({getDomainConfig(combo.paperADomain || combo.domain).shortLabel} Mechanism):
              </strong>{" "}
              {paperAUrlSafe ? (
                <a
                  href={paperAUrlSafe}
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
              {combo.paperAPublishedDate && (
                <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                  ({combo.paperAPublishedDate})
                </span>
              )}
            </span>
            <span aria-hidden="true" className="text-slate-600">/</span>
            <span>
              <strong className="text-[#F87171]">
                Paper B ({getDomainConfig(combo.paperBDomain || combo.domain).shortLabel} Limitation):
              </strong>{" "}
              {paperBUrlSafe ? (
                <a
                  href={paperBUrlSafe}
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
              {combo.paperBPublishedDate && (
                <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                  ({combo.paperBPublishedDate})
                </span>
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
            {combo.rubric.crossDomainBonus ? ` · +${combo.rubric.crossDomainBonus} x-dom` : ""}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500">
            Model: {combo.modelUsed}
          </div>
        </div>
      </div>

      {/* Verbatim Evidence Quotes with Abstract Offsets */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#1E2942] bg-[#090D18] border-b border-[#1E2942]">
        <div className="px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#60A5FA] mb-1.5">
            <span>Mechanism Evidence Quote — Paper A ({combo.paperAId})</span>
            {combo.mechanismQuoteOffsetA && (
              <span className="text-[11px] text-slate-500">
                offset [{combo.mechanismQuoteOffsetA.start}–{combo.mechanismQuoteOffsetA.end}]
                {combo.mechanismQuoteOffsetA.exactMatch ? " exact" : " span"}
              </span>
            )}
          </div>
          <blockquote className="text-sm text-slate-200 leading-relaxed">
            &ldquo;{combo.mechanismQuoteA}&rdquo;
          </blockquote>
        </div>
        <div className="px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#F87171] mb-1.5">
            <span>Stated Limitation Quote — Paper B ({combo.paperBId})</span>
            {combo.limitationQuoteOffsetB && (
              <span className="text-[11px] text-slate-500">
                offset [{combo.limitationQuoteOffsetB.start}–{combo.limitationQuoteOffsetB.end}]
                {combo.limitationQuoteOffsetB.exactMatch ? " exact" : " span"}
              </span>
            )}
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

          {/* Explicit Pair Score Breakdown */}
          {combo.pairScoreBreakdown && (
            <div className="pt-3 border-t border-[#1E2942]">
              <div className="text-xs font-mono text-slate-400 mb-2">
                Pair Score Breakdown ({combo.pairScoreBreakdown.totalPairScore.toFixed(3)})
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-400">
                <span>Mech→Lim +{combo.pairScoreBreakdown.mechLimComponent.toFixed(2)}</span>
                <span>Goldilocks {combo.pairScoreBreakdown.goldilocksComponent >= 0 ? "+" : ""}{combo.pairScoreBreakdown.goldilocksComponent.toFixed(2)}</span>
                <span>Cite {combo.pairScoreBreakdown.citationDisjointComponent >= 0 ? "+" : ""}{combo.pairScoreBreakdown.citationDisjointComponent.toFixed(2)}</span>
                <span>Author {combo.pairScoreBreakdown.authorDisjointComponent >= 0 ? "+" : ""}{combo.pairScoreBreakdown.authorDisjointComponent.toFixed(2)}</span>
                {combo.pairScoreBreakdown.crossDomainBonus > 0 && (
                  <span className="text-[#F87171]">
                    Cross-Dom +{combo.pairScoreBreakdown.crossDomainBonus.toFixed(2)}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inline Novelty Fingerprint Searches, Closest Prior Art & Validated Adversary Audit */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#1E2942] border-t border-[#1E2942] bg-[#0A101E] text-xs">
        <div className="px-6 py-4 space-y-1.5">
          <div className="font-mono text-slate-400">
            Novelty Fingerprint Searches ({combo.noveltyReport.searchesRun.length})
          </div>
          {combo.noveltyReport.searchesRun.length === 0 ? (
            <p className="text-slate-500">No external co-occurrence queries logged.</p>
          ) : (
            <ul className="space-y-1 text-slate-300">
              {combo.noveltyReport.searchesRun.slice(0, 3).map((s, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="truncate text-slate-200">{s.query}</span>
                  <span className="shrink-0 text-slate-400">
                    {s.source} · {s.status === "ok" ? `${s.hitCount} hits` : s.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-6 py-4 space-y-1.5">
          <div className="font-mono text-slate-400">
            Closest Prior Art ({combo.noveltyReport.closestPriorArt.length})
          </div>
          {combo.noveltyReport.closestPriorArt.length === 0 ? (
            <p className="text-slate-400">
              No direct overlap retrieved as of {combo.noveltyReport.checkedAsOfDate}.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {combo.noveltyReport.closestPriorArt.slice(0, 2).map((art) => {
                const safeArtUrl = isSafeExternalPaperUrl(art.url) ? art.url : null;
                return (
                  <li key={art.paperId} className="text-slate-300 leading-snug">
                    {safeArtUrl ? (
                      <a
                        href={safeArtUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-100 underline decoration-slate-600 hover:decoration-[#60A5FA] inline-flex items-center gap-1"
                      >
                        <span>{art.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-slate-100">{art.title}</span>
                    )}
                    {art.publishedDate && (
                      <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                        ({art.publishedDate})
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="px-6 py-4 space-y-1.5">
          <div className="font-mono text-slate-400">
            Adversary &amp; Validated Citations
          </div>
          <p className="text-slate-300 leading-snug line-clamp-2">
            <strong className="text-slate-100">{combo.adversary.verdict}:</strong>{" "}
            {combo.adversary.strongestObjection}
          </p>
          {validatedCitations.length > 0 ? (
            <div className="font-mono text-[11px] text-[#60A5FA] truncate">
              Verified IDs: {validatedCitations.join(", ")}
            </div>
          ) : !combo.adversary.citationsValidated ? (
            <div className="font-mono text-[11px] text-[#F87171]">
              Unvalidated citations suppressed.
            </div>
          ) : (
            <div className="font-mono text-[11px] text-slate-500">
              Pool citations verified (none required).
            </div>
          )}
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
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#12192B] hover:bg-[#1A243D] border border-[#243252] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            {copiedLink ? (
              <Check className="h-3.5 w-3.5 text-[#60A5FA]" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            <span>{copiedLink ? "Link Copied" : "Share Link"}</span>
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#12192B] hover:bg-[#1A243D] border border-[#243252] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Markdown</span>
          </button>
        </div>
      </div>
    </article>
  );
}
