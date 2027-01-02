"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  X,
  ExternalLink,
  Eye,
  ShieldAlert,
  ShieldCheck,
  Download,
  Check,
  Link2,
  GitBranch,
  Database,
  FileText,
  Sparkles,
  Play,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import type { CanvasGraphData, CanvasNode } from "@/lib/canvasGraph";
import {
  filterRenderableCitations,
  isSafeExternalPaperUrl,
} from "@/lib/citations";
import { getDomainConfig } from "@/lib/domains";
import { formatComboMarkdown } from "@/lib/markdownExport";
import type {
  BudgetCounterRecord,
  ComboRecord,
  IdeaRunResult,
} from "@/lib/types";

interface NodeInspectorDrawerProps {
  node: CanvasNode | null;
  graph: CanvasGraphData;
  run: IdeaRunResult;
  budget: BudgetCounterRecord;
  watchedComboIds: Set<string>;
  isRunning: boolean;
  onClose: () => void;
  onJumpToNodeId: (nodeId: string) => void;
  onInspectNovelty: (combo: ComboRecord) => void;
  onSaveWatch: (combo: ComboRecord) => Promise<void>;
  onRunLive: () => void;
}

export default function NodeInspectorDrawer({
  node,
  graph,
  run,
  budget,
  watchedComboIds,
  isRunning,
  onClose,
  onJumpToNodeId,
  onInspectNovelty,
  onSaveWatch,
  onRunLive,
}: NodeInspectorDrawerProps) {
  const [copiedForNodeId, setCopiedForNodeId] = useState<string | null>(null);
  const [savingForNodeId, setSavingForNodeId] = useState<string | null>(null);
  const copiedMarkdown = Boolean(node && copiedForNodeId === node.id);
  const savingWatch = Boolean(node && savingForNodeId === node.id);

  useEffect(() => {
    if (!node) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [node, onClose]);

  const combo =
    node?.comboId ? graph.comboLookup[node.comboId] ?? null : null;
  const paper =
    node?.paperId ? graph.paperLookup[node.paperId] ?? null : null;

  const handleExportMarkdown = async (targetCombo: ComboRecord) => {
    const md = formatComboMarkdown(targetCombo, run.prompt);
    const activeNodeId = node?.id ?? null;
    try {
      await navigator.clipboard.writeText(md);
      setCopiedForNodeId(activeNodeId);
      setTimeout(() => {
        setCopiedForNodeId((curr) => (curr === activeNodeId ? null : curr));
      }, 2400);
    } catch {
      // Fallback download still executes below
    }
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `arxynth-${targetCombo.id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleWatchClick = async (targetCombo: ComboRecord) => {
    const activeNodeId = node?.id ?? null;
    setSavingForNodeId(activeNodeId);
    try {
      await onSaveWatch(targetCombo);
    } finally {
      setSavingForNodeId((curr) => (curr === activeNodeId ? null : curr));
    }
  };

  return (
    <AnimatePresence>
      {node && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Slide-Over Panel */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
            role="dialog"
            aria-modal="true"
            aria-label={`Inspect ${node.title}`}
            className="relative z-10 h-full w-full max-w-2xl border-l border-[#1E2942] bg-[#080D1A] text-slate-100 shadow-2xl flex flex-col"
          >
            {/* Sticky Drawer Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#1E2942] bg-[#0B1224] px-5 py-4">
              <div className="min-w-0 space-y-1">
                <div className="font-mono text-[11px] uppercase tracking-wider text-cyan-300">
                  {node.meta}
                </div>
                <h2 className="font-display text-lg font-bold text-white leading-snug">
                  {combo ? combo.title : paper ? paper.title : node.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#1E2942] p-1.5 text-slate-400 hover:bg-[#141F3A] hover:text-white transition-colors cursor-pointer shrink-0"
                aria-label="Close inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-sm">
              {/* 1. COMBO / BRIDGE / KILLED INSPECTOR */}
              {combo && (() => {
                const isKilled = combo.status === "killed";
                const isWatched = watchedComboIds.has(combo.id);
                const safeCitations = filterRenderableCitations(combo.adversary);
                const domA = getDomainConfig(
                  combo.paperADomain || combo.domain || run.domain
                );
                const domB = getDomainConfig(
                  combo.paperBDomain || combo.domain || run.domain
                );

                return (
                  <>
                    {/* Top Metrics & Honest Status */}
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 font-mono text-xs">
                          {isKilled ? (
                            <span className="inline-flex items-center gap-1.5 text-rose-300 font-semibold">
                              <ShieldAlert className="h-4 w-4" />
                              Killed by Rubric Gate
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-cyan-300 font-semibold">
                              <ShieldCheck className="h-4 w-4" />
                              Shipped Research Lead
                            </span>
                          )}
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-300">{combo.modelUsed}</span>
                        </div>
                        <div className="font-mono text-base font-bold tabular-nums text-white">
                          Rubric {combo.rubric.total}/100
                        </div>
                      </div>

                      {combo.isCrossDomain && (
                        <div className="inline-flex items-center gap-1.5 font-mono text-xs text-rose-300">
                          <GitBranch className="h-3.5 w-3.5" />
                          <span>
                            Cross-Domain Jump:{" "}
                            {combo.crossDomainJumpLabel ||
                              `${domA.shortLabel} → ${domB.shortLabel}`}
                          </span>
                        </div>
                      )}

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {combo.noveltyReport.statusStatement}
                      </p>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleWatchClick(combo)}
                          disabled={savingWatch || isWatched}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/45 bg-cyan-950/35 hover:bg-cyan-950/60 disabled:opacity-60 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>
                            {isWatched
                              ? "Watching Lead"
                              : savingWatch
                                ? "Saving..."
                                : "Watch This Lead"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onInspectNovelty(combo)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2942] bg-[#10192E] hover:border-slate-500 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-violet-300" />
                          <span>Full Novelty Audit</span>
                        </button>

                        <Link
                          href={`/combos/${combo.id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2942] bg-[#10192E] hover:border-slate-500 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors"
                        >
                          <Link2 className="h-3.5 w-3.5 text-slate-400" />
                          <span>Share Link</span>
                        </Link>

                        <button
                          type="button"
                          onClick={() => handleExportMarkdown(combo)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2942] bg-[#10192E] hover:border-slate-500 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                        >
                          {copiedMarkdown ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span>Copied &amp; Exported .md</span>
                            </>
                          ) : (
                            <>
                              <Download className="h-3.5 w-3.5 text-slate-400" />
                              <span>Export Markdown</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Explicit Kill Reasons if Killed */}
                    {isKilled && combo.killReasons.length > 0 && (
                      <div className="rounded-xl border border-rose-500/45 bg-[#180A11] p-4 space-y-2">
                        <div className="font-mono text-xs uppercase tracking-wider text-rose-300">
                          Deterministic Kill Reasons
                        </div>
                        <ul className="space-y-1.5 text-xs text-rose-100 list-disc pl-4">
                          {combo.killReasons.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Source Papers A & B with Verbatim Quotes, Offsets & Published Dates */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-cyan-500/35 bg-[#0A1324] p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-cyan-300">
                          <span className="truncate">PAPER A · MECHANISM ({domA.shortLabel})</span>
                          {combo.paperAPublishedDate && (
                            <span className="text-slate-400 shrink-0 whitespace-nowrap">
                              {combo.paperAPublishedDate}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white leading-snug">
                          {isSafeExternalPaperUrl(combo.paperAUrl) ? (
                            <a
                              href={combo.paperAUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-cyan-200 inline-flex items-start gap-1"
                            >
                              <span>{combo.paperATitle}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 mt-0.5" />
                            </a>
                          ) : (
                            combo.paperATitle
                          )}
                        </div>
                        <blockquote className="rounded-lg bg-[#060B16] p-2.5 text-xs text-slate-200 italic leading-relaxed border border-[#1E2942]">
                          &ldquo;{combo.mechanismQuoteA}&rdquo;
                        </blockquote>
                        {combo.mechanismQuoteOffsetA && (
                          <div className="font-mono text-[10px] text-slate-400">
                            Abstract offset [{combo.mechanismQuoteOffsetA.start}–
                            {combo.mechanismQuoteOffsetA.end}] ·{" "}
                            {combo.mechanismQuoteOffsetA.exactMatch
                              ? "Exact verbatim match"
                              : "Fuzzy abstract alignment"}
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-violet-500/35 bg-[#0E1024] p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-violet-300">
                          <span className="truncate">PAPER B · LIMITATION ({domB.shortLabel})</span>
                          {combo.paperBPublishedDate && (
                            <span className="text-slate-400 shrink-0 whitespace-nowrap">
                              {combo.paperBPublishedDate}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white leading-snug">
                          {isSafeExternalPaperUrl(combo.paperBUrl) ? (
                            <a
                              href={combo.paperBUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-violet-200 inline-flex items-start gap-1"
                            >
                              <span>{combo.paperBTitle}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 mt-0.5" />
                            </a>
                          ) : (
                            combo.paperBTitle
                          )}
                        </div>
                        <blockquote className="rounded-lg bg-[#060B16] p-2.5 text-xs text-slate-200 italic leading-relaxed border border-[#1E2942]">
                          &ldquo;{combo.limitationQuoteB}&rdquo;
                        </blockquote>
                        {combo.limitationQuoteOffsetB && (
                          <div className="font-mono text-[10px] text-slate-400">
                            Abstract offset [{combo.limitationQuoteOffsetB.start}–
                            {combo.limitationQuoteOffsetB.end}] ·{" "}
                            {combo.limitationQuoteOffsetB.exactMatch
                              ? "Exact verbatim match"
                              : "Fuzzy abstract alignment"}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Hypothesis, Why Missed, Bounded Upside */}
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-3.5">
                      <div>
                        <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                          Testable Combination Hypothesis
                        </div>
                        <p className="text-sm text-slate-100 leading-relaxed">
                          {combo.hypothesis}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#1E2942]">
                        <div>
                          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                            Why Authors Missed It
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {combo.whyAuthorsMissedIt}
                          </p>
                        </div>
                        <div>
                          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                            Bounded Upside
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {combo.predictedUpside}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Decisive Test, Experiment Skeleton & Numeric Kill Criteria */}
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-3">
                      <div>
                        <div className="font-mono text-[11px] uppercase tracking-wider text-cyan-300 mb-1">
                          Cheapest Decisive Test (&lt;= 1 Day)
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed">
                          {combo.cheapestDecisiveTest}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-[#1E2942]">
                        <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                          Experiment Skeleton
                        </div>
                        <p className="text-xs font-mono text-slate-300 leading-relaxed whitespace-pre-wrap">
                          {combo.experimentSkeleton}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-[#1E2942]">
                        <div className="font-mono text-[11px] uppercase tracking-wider text-rose-300 mb-1">
                          Numeric Kill Criteria
                        </div>
                        <p className="text-xs text-rose-100 leading-relaxed">
                          {combo.killCriteria}
                        </p>
                      </div>
                    </div>

                    {/* Rubric & Deterministic Pair Breakdown */}
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-3">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        Deterministic Rubric ({combo.rubric.total}/100) &amp; Pair Geometry
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 font-mono text-xs tabular-nums">
                        <div className="rounded-lg bg-[#080E1C] p-2 border border-[#1E2942]">
                          <div className="text-[10px] text-slate-400">Fit</div>
                          <div className="text-white font-semibold">{combo.rubric.fit}/25</div>
                        </div>
                        <div className="rounded-lg bg-[#080E1C] p-2 border border-[#1E2942]">
                          <div className="text-[10px] text-slate-400">Test</div>
                          <div className="text-white font-semibold">
                            {combo.rubric.testability}/20
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#080E1C] p-2 border border-[#1E2942]">
                          <div className="text-[10px] text-slate-400">Novelty</div>
                          <div className="text-white font-semibold">
                            {combo.rubric.noveltySurvival}/20
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#080E1C] p-2 border border-[#1E2942]">
                          <div className="text-[10px] text-slate-400">Goldilocks</div>
                          <div className="text-white font-semibold">
                            {combo.rubric.goldilocks}/15
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#080E1C] p-2 border border-[#1E2942]">
                          <div className="text-[10px] text-slate-400">Disjoint</div>
                          <div className="text-white font-semibold">
                            {combo.rubric.disjointness}/10
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#080E1C] p-2 border border-[#1E2942]">
                          <div className="text-[10px] text-slate-400">Upside</div>
                          <div className="text-white font-semibold">
                            {combo.rubric.upside}/10
                          </div>
                        </div>
                      </div>

                      <div className="font-mono text-[11px] text-slate-400">
                        Cosine {combo.wholePaperCosine.toFixed(2)} · Mech→Lim{" "}
                        {combo.mechLimSimilarity.toFixed(2)} · Citation Disjoint:{" "}
                        {combo.citationDisjoint ? "Yes" : "No"} · Author Disjoint:{" "}
                        {combo.authorDisjoint === false ? "No" : "Yes"}
                        {combo.rubric.crossDomainBonus
                          ? ` · Cross-Domain Bonus +${combo.rubric.crossDomainBonus}`
                          : ""}
                      </div>

                      {/* 5 Hard Gates */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-mono pt-1">
                        {[
                          ["Quoted Evidence (A & B)", combo.rubric.gates.quotedEvidenceBothSides],
                          ["Goldilocks Similarity Band", combo.rubric.gates.goldilocksBand],
                          ["Testable <= 1 Day", combo.rubric.gates.testableWithinOneDay],
                          ["Bounded Upside", combo.rubric.gates.quantifiedBoundedUpside],
                          ["Sub-Community Disjoint", combo.rubric.gates.subCommunityDisjoint],
                        ].map(([label, ok]) => (
                          <div
                            key={String(label)}
                            className="flex items-center gap-1.5 text-slate-300"
                          >
                            {ok ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                            )}
                            <span>{String(label)}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Adversary Kill Attempt, Validated Citations & Novelty Fingerprints */}
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] uppercase tracking-wider text-violet-300">
                          Adversary Verdict: {combo.adversary.verdict}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          Triviality: {combo.adversary.trivialityRisk} · Residual Prior-Art Risk:{" "}
                          {combo.noveltyReport.residualRisk.toUpperCase()}
                        </span>
                      </div>

                      <p className="text-xs text-slate-200 leading-relaxed">
                        <strong className="text-white">Strongest Objection:</strong>{" "}
                        {combo.adversary.strongestObjection}
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        <strong className="text-white">Why Still Testable:</strong>{" "}
                        {combo.adversary.whyStillTestable}
                      </p>

                      {/* Strictly Validated Citations Only */}
                      <div className="pt-2 border-t border-[#1E2942] text-xs">
                        <span className="font-mono text-[11px] text-slate-400">
                          Validated Retrieved Citations:{" "}
                        </span>
                        {safeCitations.length > 0 ? (
                          <span className="font-mono text-cyan-300">
                            {safeCitations.join(", ")}
                          </span>
                        ) : (
                          <span className="font-mono text-slate-500">
                            None rendered (only verified retrieved paper IDs allowed)
                          </span>
                        )}
                      </div>

                      {/* Novelty Fingerprint Searches */}
                      {combo.noveltyReport.searchesRun.length > 0 && (
                        <div className="pt-2 border-t border-[#1E2942] space-y-1">
                          <div className="font-mono text-[11px] text-slate-400">
                            Novelty Fingerprint Searches (as of{" "}
                            {combo.noveltyReport.checkedAsOfDate}):
                          </div>
                          <ul className="space-y-1 font-mono text-[11px] text-slate-300">
                            {combo.noveltyReport.searchesRun.map((s, idx) => (
                              <li key={idx}>
                                &ldquo;{s.query}&rdquo; ({s.source}:{" "}
                                {s.status === "ok" ? `${s.hitCount} hits` : s.status})
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Closest Prior Art */}
                      {combo.noveltyReport.closestPriorArt.length > 0 && (
                        <div className="pt-2 border-t border-[#1E2942] space-y-1.5">
                          <div className="font-mono text-[11px] text-slate-400">
                            Closest Prior Art Retrieved:
                          </div>
                          {combo.noveltyReport.closestPriorArt.map((art, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg bg-[#080E1C] p-2.5 border border-[#1E2942] text-xs space-y-1"
                            >
                              <div className="font-medium text-white">
                                {isSafeExternalPaperUrl(art.url) ? (
                                  <a
                                    href={art.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:text-cyan-300 inline-flex items-center gap-1"
                                  >
                                    <span>{art.title}</span>
                                    <ExternalLink className="h-3 w-3 shrink-0" />
                                  </a>
                                ) : (
                                  art.title
                                )}
                                <span className="ml-2 font-mono text-[10px] text-slate-400">
                                  {art.publishedDate}
                                </span>
                              </div>
                              <p className="text-slate-400">{art.whyNotSame}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}

              {/* 2. PAPER INSPECTOR */}
              {!combo && paper && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-slate-400">
                      <span>
                        <FileText className="inline h-3.5 w-3.5 mr-1 text-cyan-300" />
                        {getDomainConfig(paper.domain).label}
                        {paper.publishedDate ? ` · ${paper.publishedDate}` : ""}
                      </span>
                      <span>ID: {paper.id}</span>
                    </div>

                    {paper.authors && paper.authors.length > 0 && (
                      <p className="text-xs text-slate-400">
                        Authors: {paper.authors.slice(0, 6).join(", ")}
                        {paper.authors.length > 6 ? " et al." : ""}
                      </p>
                    )}

                    {isSafeExternalPaperUrl(paper.url) && (
                      <a
                        href={paper.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-cyan-300 hover:underline"
                      >
                        <span>Open Source Record</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>

                  {paper.mechanismQuote && (
                    <div className="rounded-xl border border-cyan-500/35 bg-[#0A1324] p-4 space-y-1.5">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-cyan-300">
                        Extracted Mechanism Quote
                      </div>
                      <p className="text-xs text-slate-100 italic leading-relaxed">
                        &ldquo;{paper.mechanismQuote}&rdquo;
                      </p>
                    </div>
                  )}

                  {paper.limitationQuote && (
                    <div className="rounded-xl border border-violet-500/35 bg-[#0E1024] p-4 space-y-1.5">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-violet-300">
                        Extracted Limitation Quote
                      </div>
                      <p className="text-xs text-slate-100 italic leading-relaxed">
                        &ldquo;{paper.limitationQuote}&rdquo;
                      </p>
                    </div>
                  )}

                  {paper.abstract && (
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-1.5">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        Retrieved Abstract
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {paper.abstract}
                      </p>
                    </div>
                  )}

                  {paper.connectedComboIds.length > 0 && (
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-2">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        Connected Leads &amp; Candidates
                      </div>
                      <div className="space-y-1.5">
                        {paper.connectedComboIds.map((cid) => {
                          const linked = graph.comboLookup[cid];
                          if (!linked) return null;
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => onJumpToNodeId(`node_outcome_${cid}`)}
                              className="w-full rounded-lg border border-[#1E2942] bg-[#080E1C] hover:border-cyan-400/60 px-3 py-2 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
                            >
                              <span className="text-xs font-medium text-white truncate">
                                {linked.title}
                              </span>
                              <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                                {linked.status === "killed" ? "Killed" : "Lead"}{" "}
                                {linked.rubric.total}/100
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3. RETRIEVAL SOURCE INSPECTOR */}
              {node.kind === "source" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-3">
                    <div className="font-mono text-[11px] uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <Database className="h-3.5 w-3.5" />
                      <span>Multi-Source Retrieval Health</span>
                    </div>
                    {[
                      ["arXiv Queue (1 req/3s)", run.sourceStatus.arxiv],
                      ["Semantic Scholar", run.sourceStatus.semanticScholar],
                      ["OpenAlex", run.sourceStatus.openAlex],
                    ].map(([label, entry]) => {
                      const e = entry as IdeaRunResult["sourceStatus"]["arxiv"];
                      return (
                        <div
                          key={String(label)}
                          className="rounded-lg border border-[#1E2942] bg-[#080E1C] p-3 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="text-xs font-semibold text-white">
                              {String(label)}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {e.note || "Active index"}
                            </div>
                          </div>
                          <div className="font-mono text-xs text-right shrink-0">
                            <div className="text-cyan-300">{e.count} papers</div>
                            <div className="text-[10px] text-slate-400">{e.status}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {run.expandedQueries.length > 0 && (
                    <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-2">
                      <div className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        Expanded Search Queries ({run.expandedQueries.length})
                      </div>
                      <ul className="space-y-1 font-mono text-xs text-slate-300">
                        {run.expandedQueries.map((q, idx) => (
                          <li key={idx}>• {q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* 4. IDEA ROOT INSPECTOR */}
              {node.kind === "idea" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#1E2942] bg-[#0C1324] p-4 space-y-3">
                    <div className="font-mono text-[11px] uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Research Idea Specification</span>
                    </div>
                    <p className="text-sm text-white leading-relaxed">{run.prompt}</p>
                    <div className="font-mono text-xs text-slate-400">
                      Domain: {getDomainConfig(run.domain).label} · Cross-Domain:{" "}
                      {run.allowCrossDomain ? "Enabled" : "Within-Domain Only"} ·{" "}
                      {run.funnel.fromCache ? "Cached Hero Run" : "Live Gemini Run"}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 font-mono text-xs tabular-nums">
                      <div className="rounded-lg bg-[#080E1C] p-2.5 border border-[#1E2942]">
                        <div className="text-[10px] text-slate-400">Deduped Papers</div>
                        <div className="text-white font-semibold">
                          {run.funnel.papersAfterDedupe}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#080E1C] p-2.5 border border-[#1E2942]">
                        <div className="text-[10px] text-slate-400">Goldilocks Pairs</div>
                        <div className="text-white font-semibold">
                          {run.funnel.goldilocksPairs}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#080E1C] p-2.5 border border-[#1E2942]">
                        <div className="text-[10px] text-slate-400">Shipped Leads</div>
                        <div className="text-cyan-300 font-semibold">
                          {run.funnel.shippedCount}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#080E1C] p-2.5 border border-[#1E2942]">
                        <div className="text-[10px] text-slate-400">Killed</div>
                        <div className="text-rose-300 font-semibold">
                          {run.funnel.killedCount}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#1E2942] flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-400">
                        Pacific Reserve ({budget.datePacific}): Flash{" "}
                        {budget.flashPrimaryUsed + budget.flashFallbackUsed}/36 · Lite{" "}
                        {budget.litePrimaryUsed + budget.liteFallbackUsed}/900
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRunLive();
                        }}
                        disabled={isRunning}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Run Live Pipeline</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
