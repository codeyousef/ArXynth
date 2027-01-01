"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import type { PresetDefinition, SimulatedArrivalItem } from "@/lib/demoData";
import { detectDomainFromPrompt, getDomainConfig, type AiDomainId } from "@/lib/domains";
import type {
  AlertRecord,
  BacktestData,
  BudgetCounterRecord,
  ComboRecord,
  IdeaConstraints,
  IdeaRunResult,
  WatchRecord,
} from "@/lib/types";
import { safeParseJson } from "@/lib/http";
import TopNav, { type WorkspaceTab } from "./TopNav";
import IdeaComposer from "./IdeaComposer";
import PipelineFunnel from "./PipelineFunnel";
import ComboCard from "./ComboCard";
import NoveltyDrawer from "./NoveltyDrawer";
import WatchPanel from "./WatchPanel";
import BacktestPanel from "./BacktestPanel";

interface ResearchCombinerAppProps {
  presets: PresetDefinition[];
  backtests: BacktestData[];
  simulatedArrivals: SimulatedArrivalItem[];
  initialWatches: WatchRecord[];
  initialAlerts: AlertRecord[];
  initialBudget: BudgetCounterRecord;
  initialTab?: WorkspaceTab;
}

export default function ResearchCombinerApp({
  presets,
  backtests,
  simulatedArrivals,
  initialWatches,
  initialAlerts,
  initialBudget,
  initialTab = "workspace",
}: ResearchCombinerAppProps) {
  const defaultPreset = presets[0];

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [selectedPresetKey, setSelectedPresetKey] = useState<string | null>(defaultPreset.key);
  const [prompt, setPrompt] = useState(defaultPreset.prompt);
  const [domainOverride, setDomainOverride] = useState<AiDomainId | null>(defaultPreset.domain);
  const [allowCrossDomain, setAllowCrossDomain] = useState(true);
  const [constraints, setConstraints] = useState<IdeaConstraints>(defaultPreset.constraints);
  const [currentRun, setCurrentRun] = useState<IdeaRunResult>(defaultPreset.result);

  const [isRunning, setIsRunning] = useState(false);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [noveltyCombo, setNoveltyCombo] = useState<ComboRecord | null>(null);

  const [watches, setWatches] = useState<WatchRecord[]>(initialWatches);
  const [alerts, setAlerts] = useState<AlertRecord[]>(initialAlerts);
  const [budget, setBudget] = useState<BudgetCounterRecord>(initialBudget);
  const [watchedComboIds, setWatchedComboIds] = useState<Set<string>>(
    () => new Set(initialWatches.flatMap((w) => w.comboIds))
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const autoDetectedDomain = useMemo(
    () => detectDomainFromPrompt(prompt).domain,
    [prompt]
  );
  const activeDomain: AiDomainId = domainOverride ?? autoDetectedDomain;

  const handleSelectPreset = (preset: PresetDefinition) => {
    setSelectedPresetKey(preset.key);
    setPrompt(preset.prompt);
    setDomainOverride(preset.domain);
    setConstraints(preset.constraints);
    setCurrentRun(preset.result);
    setRunError(null);
    setActiveTab("workspace");
  };

  const handleRunLivePipeline = async () => {
    setActiveTab("workspace");
    setIsRunning(true);
    setProgressMessage(
      `Connecting to live ArXynth pipeline (${getDomainConfig(activeDomain).label})...`
    );
    setRunError(null);
    setToastMessage(null);
    try {
      const res = await fetch("/api/pipeline/run?stream=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          domain: activeDomain,
          allowCrossDomain,
          presetKey: selectedPresetKey ?? undefined,
          constraints,
          forceLive: true,
        }),
      });

      const contentType = res.headers.get("content-type") || "";

      if (!res.ok || !contentType.includes("application/x-ndjson") || !res.body) {
        const data = await safeParseJson<{
          result?: IdeaRunResult;
          budget?: BudgetCounterRecord;
          error?: string;
        }>(res);
        if (!res.ok) throw new Error(data.error || `Live pipeline failed (HTTP ${res.status}).`);
        if (!data.result) throw new Error("Server returned an incomplete pipeline response.");
        setCurrentRun(data.result);
        if (data.budget) setBudget(data.budget);
        setToastMessage(
          `Live pipeline finished: ${data.result.funnel.papersAfterDedupe} papers retrieved, ${data.result.funnel.shippedCount} lead(s) shipped, ${data.result.funnel.killedCount} killed.`
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalResult: IdeaRunResult | null = null;
      let finalBudget: BudgetCounterRecord | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          let evt: {
            type?: string;
            message?: string;
            result?: IdeaRunResult;
            budget?: BudgetCounterRecord;
            error?: string;
          };
          try {
            evt = JSON.parse(line);
          } catch {
            continue;
          }
          if (evt.type === "progress" && evt.message) {
            setProgressMessage(evt.message);
          } else if (evt.type === "done" && evt.result) {
            finalResult = evt.result;
            finalBudget = evt.budget ?? null;
          } else if (evt.type === "error") {
            throw new Error(evt.error || "Live pipeline execution failed.");
          }
        }
      }

      if (buffer.trim()) {
        try {
          const evt = JSON.parse(buffer.trim()) as {
            type?: string;
            result?: IdeaRunResult;
            budget?: BudgetCounterRecord;
            error?: string;
          };
          if (evt.type === "done" && evt.result) {
            finalResult = evt.result;
            finalBudget = evt.budget ?? null;
          } else if (evt.type === "error") {
            throw new Error(evt.error || "Live pipeline execution failed.");
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && !parseErr.message.includes("JSON")) {
            throw parseErr;
          }
        }
      }

      if (!finalResult) {
        throw new Error(
          "Live pipeline connection ended before returning final results. Please retry."
        );
      }

      setCurrentRun(finalResult);
      if (finalBudget) setBudget(finalBudget);
      setToastMessage(
        `Live pipeline finished: ${finalResult.funnel.papersAfterDedupe} papers retrieved, ${finalResult.funnel.shippedCount} lead(s) shipped, ${finalResult.funnel.killedCount} killed.`
      );
    } catch (err) {
      setRunError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsRunning(false);
      setProgressMessage(null);
    }
  };

  const saveCombosAsWatch = async (
    combosToWatch: ComboRecord[],
    label: string,
    domain?: AiDomainId
  ) => {
    const payload = {
      ideaId: currentRun.ideaId,
      domain: domain || currentRun.domain || activeDomain,
      label: label.slice(0, 180),
      queries:
        currentRun.expandedQueries.length > 0
          ? currentRun.expandedQueries.slice(0, 5)
          : [prompt.slice(0, 120)],
      comboIds: combosToWatch.map((c) => c.id),
      fingerprints: combosToWatch.map((c) => ({
        comboId: c.id,
        comboTitle: c.title,
        paperAId: c.paperAId,
        paperBId: c.paperBId,
        mechanismTerms: [c.paperATitle.slice(0, 100)],
        limitationTerms: [c.paperBTitle.slice(0, 100)],
        hypothesisSummary: c.hypothesis.slice(0, 750),
      })),
    };

    const res = await fetch("/api/watches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await safeParseJson<{ watch?: WatchRecord; error?: string }>(res);
    if (!res.ok || !data.watch) throw new Error(data.error || "Could not save watch.");

    setWatches((prev) => [data.watch!, ...prev]);
    setWatchedComboIds((prev) => {
      const next = new Set(prev);
      combosToWatch.forEach((c) => next.add(c.id));
      return next;
    });
    setToastMessage(`Saved "${data.watch.label}" to Firestore watch list.`);
  };

  const handleSaveSingleComboWatch = async (combo: ComboRecord) => {
    try {
      await saveCombosAsWatch([combo], combo.title, combo.domain || currentRun.domain);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : String(err));
    }
  };

  const allPrecomputedShipped = useMemo(
    () => presets.flatMap((p) => p.result.shippedCombos),
    [presets]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#07090F] text-slate-100">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onPrimaryAction={handleRunLivePipeline}
        isRunning={isRunning}
      />

      <main className="flex-1">
        {activeTab === "workspace" && (
          <motion.div
            key="workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
          >
            <IdeaComposer
              presets={presets}
              selectedPresetKey={selectedPresetKey}
              prompt={prompt}
              activeDomain={activeDomain}
              autoDetectedDomain={autoDetectedDomain}
              isDomainOverridden={domainOverride !== null && domainOverride !== autoDetectedDomain}
              allowCrossDomain={allowCrossDomain}
              constraints={constraints}
              isRunning={isRunning}
              error={runError}
              onSelectPreset={handleSelectPreset}
              onSelectDomain={(dom) => {
                setDomainOverride(dom);
                setSelectedPresetKey(null);
              }}
              onToggleCrossDomain={setAllowCrossDomain}
              onPromptChange={(val) => {
                setPrompt(val);
                setDomainOverride(null);
                setSelectedPresetKey(null);
              }}
              onConstraintsChange={setConstraints}
              onRunLive={handleRunLivePipeline}
            />

            <PipelineFunnel
              funnel={currentRun.funnel}
              sourceStatus={currentRun.sourceStatus}
              expandedQueries={currentRun.expandedQueries}
              killedCombos={currentRun.killedCombos}
            />

            <section className="mx-auto max-w-[1360px] px-6 py-8 space-y-6">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    Shipped Research Leads ({currentRun.shippedCombos.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Max 3 leads scoring &gt; 65/100 after passing all 5 triviality, Goldilocks, testability, and citation-integrity gates. Cross-domain jumps earn a non-gate bonus.
                  </p>
                </div>

                <div className="text-xs font-mono tabular-nums text-slate-400">
                  Pacific Daily Reserve ({budget.datePacific}): Flash {budget.flashPrimaryUsed + budget.flashFallbackUsed}/36 · Lite{" "}
                  {budget.litePrimaryUsed + budget.liteFallbackUsed}/900
                </div>
              </div>

              {toastMessage && (
                <div className="rounded-md border border-[#1E3A5F] bg-[#0C172B] px-4 py-3 text-xs text-blue-100">
                  {toastMessage}
                </div>
              )}

              {isRunning ? (
                <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-8 space-y-3">
                  <div className="text-sm font-semibold text-white">
                    {progressMessage || "Running live ArXynth pipeline..."}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                    Streaming live stage progress from Gemini Flash-Lite, arXiv (3s polite spacing) + Semantic Scholar/OpenAlex, v2 facet extraction with quote offsets, dual-space embeddings, cross-domain Goldilocks pairing, top-3 synthesis, and separate adversarial kill checks. Every call is logged live to Firestore.
                  </p>
                </div>
              ) : currentRun.shippedCombos.length === 0 ? (
                <div className="rounded-md border border-[#3F1D24] bg-[#140B10] p-6 space-y-2">
                  <h3 className="text-base font-semibold text-white">
                    All synthesized pairs were killed by the deterministic rubric gates
                  </h3>
                  <p className="text-xs text-red-200 leading-relaxed">
                    Zero candidates cleared both the 5 hard gates and the 65/100 score threshold. Expand the killed ledger above to inspect exact rejection reasons, or broaden your constraints and run again.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {currentRun.shippedCombos.map((combo, idx) => (
                    <ComboCard
                      key={combo.id}
                      combo={combo}
                      rankIndex={idx}
                      ideaPrompt={currentRun.prompt}
                      isWatched={watchedComboIds.has(combo.id)}
                      onInspectNovelty={setNoveltyCombo}
                      onSaveWatch={handleSaveSingleComboWatch}
                    />
                  ))}
                </div>
              )}
            </section>
          </motion.div>
        )}

        {activeTab === "watch" && (
          <motion.div
            key="watch"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
          >
            <WatchPanel
              watches={watches}
              alerts={alerts}
              activeCombos={
                currentRun.shippedCombos.length > 0
                  ? [
                      ...currentRun.shippedCombos,
                      ...allPrecomputedShipped.filter(
                        (c) => !currentRun.shippedCombos.some((s) => s.id === c.id)
                      ),
                    ]
                  : allPrecomputedShipped
              }
              simulatedArrivals={simulatedArrivals}
              onRefreshData={(nextWatches, nextAlerts) => {
                setWatches(nextWatches);
                setAlerts(nextAlerts);
                setWatchedComboIds(new Set(nextWatches.flatMap((w) => w.comboIds)));
              }}
              onSaveCurrentRunToWatch={async () => {
                const combos =
                  currentRun.shippedCombos.length > 0
                    ? currentRun.shippedCombos
                    : presets[0].result.shippedCombos;
                await saveCombosAsWatch(
                  combos,
                  `Watch (${getDomainConfig(currentRun.domain).shortLabel}): ${currentRun.prompt.slice(0, 60)}`,
                  currentRun.domain
                );
              }}
            />
          </motion.div>
        )}

        {activeTab === "backtest" && (
          <motion.div
            key="backtest"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
          >
            <BacktestPanel backtests={backtests} />
          </motion.div>
        )}
      </main>

      <footer className="border-t border-[#1E2942] bg-[#07090F]">
        <div className="mx-auto max-w-[1360px] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
          <p>
            ArXynth (not affiliated with arXiv) — Thank you to arXiv for use of its open access interoperability. Abstracts are linked back to original source records.
          </p>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link href="/about" className="hover:text-white transition-colors">
              About &amp; Limits (/about)
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/logs" className="hover:text-white transition-colors">
              Judge Audit Logs (/logs)
            </Link>
            <span aria-hidden="true">·</span>
            <a href="/api/health" className="hover:text-white transition-colors font-mono">
              /api/health
            </a>
          </div>
        </div>
      </footer>

      <NoveltyDrawer combo={noveltyCombo} onClose={() => setNoveltyCombo(null)} />
    </div>
  );
}
