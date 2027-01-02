"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  ChevronUp,
  Play,
  Loader2,
  SlidersHorizontal,
  GitBranch,
  AlertCircle,
  X,
  CheckCircle2,
} from "lucide-react";
import type { PresetDefinition } from "@/lib/demoData";
import { DOMAIN_LIST, getDomainConfig, type AiDomainId } from "@/lib/domains";
import type {
  BudgetCounterRecord,
  IdeaConstraints,
  IdeaRunResult,
} from "@/lib/types";

interface FloatingPromptBarProps {
  presets: PresetDefinition[];
  selectedPresetKey: string | null;
  prompt: string;
  activeDomain: AiDomainId;
  autoDetectedDomain: AiDomainId;
  isDomainOverridden: boolean;
  allowCrossDomain: boolean;
  constraints: IdeaConstraints;
  currentRun: IdeaRunResult;
  budget: BudgetCounterRecord;
  isRunning: boolean;
  error: string | null;
  toastMessage: string | null;
  onDismissToast: () => void;
  onSelectPreset: (preset: PresetDefinition) => void;
  onSelectDomain: (domain: AiDomainId | null) => void;
  onToggleCrossDomain: (enabled: boolean) => void;
  onPromptChange: (value: string) => void;
  onConstraintsChange: (next: IdeaConstraints) => void;
  onRunLive: () => void;
}

export default function FloatingPromptBar({
  presets,
  selectedPresetKey,
  prompt,
  activeDomain,
  autoDetectedDomain,
  isDomainOverridden,
  allowCrossDomain,
  constraints,
  currentRun,
  budget,
  isRunning,
  error,
  toastMessage,
  onDismissToast,
  onSelectPreset,
  onSelectDomain,
  onToggleCrossDomain,
  onPromptChange,
  onConstraintsChange,
  onRunLive,
}: FloatingPromptBarProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const domainCfg = getDomainConfig(activeDomain);

  // Close drawer on Escape or outside click
  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsDrawerOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setIsDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isDrawerOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRunning && prompt.trim().length >= 8) {
      setIsDrawerOpen(false);
      onRunLive();
    }
  };

  return (
    <div
      ref={barRef}
      data-canvas-ui="true"
      className="pointer-events-none absolute top-3.5 left-3 right-3 z-30 flex flex-col items-center"
    >
      <div className="pointer-events-auto w-full max-w-4xl space-y-2">
        {/* Compact Primary Floating Bar */}
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#1E2942] bg-[#090E1B]/92 backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.55)] p-2 flex flex-col sm:flex-row sm:items-center gap-2"
        >
          <div className="flex-1 flex items-center gap-2 min-w-0 px-1.5">
            <label htmlFor="arxynth-canvas-prompt" className="sr-only">
              Research idea prompt
            </label>
            <input
              id="arxynth-canvas-prompt"
              type="text"
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              placeholder="Enter any AI research idea (e.g., faster text-to-video with temporal consistency)..."
              className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none truncate"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* Presets & Domain Drawer Toggle */}
            <button
              type="button"
              data-testid="presets-toggle"
              onClick={() => setIsDrawerOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                isDrawerOpen
                  ? "border-cyan-400/60 bg-cyan-950/40 text-cyan-200"
                  : "border-[#1E2942] bg-[#0F172A] text-slate-200 hover:border-slate-500"
              }`}
              aria-expanded={isDrawerOpen}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" />
              <span>{domainCfg.shortLabel}</span>
              <span className="font-mono text-[10px] text-slate-400 hidden sm:inline">
                {currentRun.funnel.fromCache ? "Cached" : "Live"}
              </span>
              {isDrawerOpen ? (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>

            {/* Cross-Domain Toggle */}
            <button
              type="button"
              onClick={() => onToggleCrossDomain(!allowCrossDomain)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                allowCrossDomain
                  ? "border-rose-500/45 bg-rose-950/35 text-rose-200"
                  : "border-[#1E2942] bg-[#0F172A] text-slate-400 hover:text-slate-200"
              }`}
              title="Allow cross-domain mechanism jumps across AI fields"
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Cross-Domain</span>
              <span>{allowCrossDomain ? "ON" : "OFF"}</span>
            </button>

            {/* Primary Live Gemini Run CTA */}
            <button
              type="submit"
              disabled={isRunning || prompt.trim().length < 8}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-50 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Running...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Run Live</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Inline Error Alert */}
        {error && (
          <div className="rounded-lg border border-rose-500/50 bg-[#1A0B11]/95 px-3.5 py-2 text-xs text-rose-200 flex items-center gap-2 backdrop-blur-md">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span className="flex-1">{error}</span>
          </div>
        )}

        {/* Dismissible Toast Notice */}
        {toastMessage && !error && (
          <div className="rounded-lg border border-cyan-500/40 bg-[#0A1726]/95 px-3.5 py-2 text-xs text-cyan-100 flex items-center justify-between gap-2 backdrop-blur-md">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="h-4 w-4 text-cyan-300 shrink-0" />
              <span className="truncate">{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={onDismissToast}
              className="text-slate-400 hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Collapsible Presets, Domains & Constraints Popover */}
        <AnimatePresence>
          {isDrawerOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
              className="rounded-xl border border-[#1E2942] bg-[#090E1B]/96 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.75)] p-4 space-y-4 max-h-[72vh] overflow-y-auto"
            >
              {/* Run Stats + Daily Budget Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2942] pb-2.5 text-[11px] font-mono text-slate-400">
                <div>
                  Funnel: {currentRun.funnel.papersAfterDedupe} papers ·{" "}
                  {currentRun.funnel.goldilocksPairs} Goldilocks pairs ·{" "}
                  <span className="text-cyan-300">
                    {currentRun.funnel.shippedCount} shipped
                  </span>{" "}
                  ·{" "}
                  <span className="text-rose-300">
                    {currentRun.funnel.killedCount} killed
                  </span>
                </div>
                <div className="tabular-nums">
                  Reserve ({budget.datePacific}): Flash{" "}
                  {budget.flashPrimaryUsed + budget.flashFallbackUsed}/36 · Lite{" "}
                  {budget.litePrimaryUsed + budget.liteFallbackUsed}/900
                </div>
              </div>

              {/* 8 Instant Domain Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                    8 Runnable Domain Presets (Instant Cached Demo + Live Gemini)
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {presets.map((preset) => {
                    const active = selectedPresetKey === preset.key;
                    const pDom = getDomainConfig(preset.domain);
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => {
                          onSelectPreset(preset);
                          setIsDrawerOpen(false);
                        }}
                        className={`rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                          active
                            ? "border-cyan-400/70 bg-cyan-950/35 text-white"
                            : "border-[#1E2942] bg-[#0D1426] text-slate-300 hover:border-slate-500 hover:text-white"
                        }`}
                      >
                        <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                          {pDom.shortLabel}
                        </div>
                        <div className="text-xs font-medium line-clamp-1 mt-0.5">
                          {preset.prompt}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 12 AI Domains Taxonomy Override */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                    Target AI Domain Override (Auto-detected:{" "}
                    {getDomainConfig(autoDetectedDomain).shortLabel})
                  </span>
                  {isDomainOverridden && (
                    <button
                      type="button"
                      onClick={() => onSelectDomain(null)}
                      className="font-mono text-[11px] text-cyan-300 hover:underline cursor-pointer"
                    >
                      Reset to Auto
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DOMAIN_LIST.map((cfg) => {
                    const isSelected = activeDomain === cfg.id;
                    return (
                      <button
                        key={cfg.id}
                        type="button"
                        onClick={() => onSelectDomain(cfg.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-mono transition-colors cursor-pointer ${
                          isSelected
                            ? "border-violet-400/75 bg-violet-950/45 text-violet-100"
                            : "border-[#1E2942] bg-[#0D1426] text-slate-400 hover:text-white hover:border-slate-500"
                        }`}
                      >
                        {cfg.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional 4 Constraints */}
              <div className="space-y-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Optional Experiment Constraints (Goldilocks Band [
                  {domainCfg.goldilocksMin.toFixed(2)}–{domainCfg.goldilocksMax.toFixed(2)}])
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={constraints.datasetConstraint}
                    onChange={(e) =>
                      onConstraintsChange({
                        ...constraints,
                        datasetConstraint: e.target.value,
                      })
                    }
                    placeholder="Dataset / benchmark"
                    className="rounded-lg border border-[#1E2942] bg-[#0D1426] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={constraints.computeConstraint}
                    onChange={(e) =>
                      onConstraintsChange({
                        ...constraints,
                        computeConstraint: e.target.value,
                      })
                    }
                    placeholder="Compute (e.g. 1x A100 <= 1 day)"
                    className="rounded-lg border border-[#1E2942] bg-[#0D1426] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={constraints.mustUse}
                    onChange={(e) =>
                      onConstraintsChange({
                        ...constraints,
                        mustUse: e.target.value,
                      })
                    }
                    placeholder="Must include mechanism"
                    className="rounded-lg border border-[#1E2942] bg-[#0D1426] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={constraints.mustAvoid}
                    onChange={(e) =>
                      onConstraintsChange({
                        ...constraints,
                        mustAvoid: e.target.value,
                      })
                    }
                    placeholder="Must avoid"
                    className="rounded-lg border border-[#1E2942] bg-[#0D1426] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
