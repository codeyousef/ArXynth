"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { buildResearchCanvasGraph, type CanvasNode } from "@/lib/canvasGraph";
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
import ResearchNodeCanvas from "./ResearchNodeCanvas";
import FloatingPromptBar from "./FloatingPromptBar";
import NodeInspectorDrawer from "./NodeInspectorDrawer";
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

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [replayToken, setReplayToken] = useState(1);

  const [isRunning, setIsRunning] = useState(false);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [noveltyCombo, setNoveltyCombo] = useState<ComboRecord | null>(null);

  const [watches, setWatches] = useState<WatchRecord[]>(initialWatches);
  const [alerts, setAlerts] = useState<AlertRecord[]>(initialAlerts);
  const [budget, setBudget] = useState<BudgetCounterRecord>(initialBudget);
  const [watchedComboIds, setWatchedComboIds] = useState<Set<string>>(
    () => new Set(initialWatches.flatMap((w) => w.comboIds || []))
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const autoDetectedDomain = useMemo(
    () => detectDomainFromPrompt(prompt).domain,
    [prompt]
  );
  const activeDomain: AiDomainId = domainOverride ?? autoDetectedDomain;

  const canvasGraph = useMemo(
    () => buildResearchCanvasGraph(currentRun),
    [currentRun]
  );

  const selectedNode: CanvasNode | null = useMemo(
    () =>
      selectedNodeId
        ? canvasGraph.nodes.find((n) => n.id === selectedNodeId) ?? null
        : null,
    [canvasGraph.nodes, selectedNodeId]
  );

  const handleSelectPreset = (preset: PresetDefinition) => {
    setSelectedPresetKey(preset.key);
    setPrompt(preset.prompt);
    setDomainOverride(preset.domain);
    setConstraints(preset.constraints);
    setCurrentRun(preset.result);
    setSelectedNodeId(null);
    setReplayToken((t) => t + 1);
    setRunError(null);
    setActiveTab("workspace");
  };

  const handleRunLivePipeline = async () => {
    setActiveTab("workspace");
    setSelectedNodeId(null);
    setIsRunning(true);
    setProgressMessage(
      `Step 1/5: Connecting to live ArXynth pipeline (${getDomainConfig(activeDomain).label})...`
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
        setReplayToken((t) => t + 1);
        if (data.budget) setBudget(data.budget);
        setToastMessage(
          `Live run finished: ${data.result.funnel.papersAfterDedupe} papers retrieved, ${data.result.funnel.shippedCount} lead(s) shipped, ${data.result.funnel.killedCount} killed.`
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
      setReplayToken((t) => t + 1);
      if (finalBudget) setBudget(finalBudget);
      setToastMessage(
        `Live run finished: ${finalResult.funnel.papersAfterDedupe} papers retrieved, ${finalResult.funnel.shippedCount} lead(s) shipped, ${finalResult.funnel.killedCount} killed.`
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
    <div className="min-h-screen flex flex-col bg-[#05070E] text-slate-100">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onPrimaryAction={handleRunLivePipeline}
        isRunning={isRunning}
      />

      <main className="flex-1 flex flex-col">
        {activeTab === "workspace" && (
          <motion.section
            key="workspace"
            initial={false}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
            className="relative h-[calc(100vh-65px)] min-h-[640px] w-full overflow-hidden bg-[#05070E]"
          >
            <ResearchNodeCanvas
              run={currentRun}
              isRunning={isRunning}
              progressMessage={progressMessage}
              selectedNodeId={selectedNodeId}
              replayToken={replayToken}
              onSelectNode={(n) => setSelectedNodeId(n ? n.id : null)}
              onTriggerReplay={() => setReplayToken((t) => t + 1)}
            />

            <FloatingPromptBar
              presets={presets}
              selectedPresetKey={selectedPresetKey}
              prompt={prompt}
              activeDomain={activeDomain}
              autoDetectedDomain={autoDetectedDomain}
              isDomainOverridden={
                domainOverride !== null && domainOverride !== autoDetectedDomain
              }
              allowCrossDomain={allowCrossDomain}
              constraints={constraints}
              currentRun={currentRun}
              budget={budget}
              isRunning={isRunning}
              error={runError}
              toastMessage={toastMessage}
              onDismissToast={() => setToastMessage(null)}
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

            <NodeInspectorDrawer
              node={selectedNode}
              graph={canvasGraph}
              run={currentRun}
              budget={budget}
              watchedComboIds={watchedComboIds}
              isRunning={isRunning}
              onClose={() => setSelectedNodeId(null)}
              onJumpToNodeId={(id) => setSelectedNodeId(id)}
              onInspectNovelty={(c) => setNoveltyCombo(c)}
              onSaveWatch={handleSaveSingleComboWatch}
              onRunLive={handleRunLivePipeline}
            />
          </motion.section>
        )}

        {activeTab === "watch" && (
          <motion.div
            key="watch"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
            className="flex-1"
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
                setWatchedComboIds(new Set(nextWatches.flatMap((w) => w.comboIds || [])));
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
            className="flex-1"
          >
            <BacktestPanel backtests={backtests} />
          </motion.div>
        )}
      </main>

      {activeTab !== "workspace" && (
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
      )}

      <NoveltyDrawer combo={noveltyCombo} onClose={() => setNoveltyCombo(null)} />
    </div>
  );
}
