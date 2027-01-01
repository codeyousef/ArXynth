"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, GitCompareArrows, Play, SlidersHorizontal } from "lucide-react";
import type { PresetDefinition } from "@/lib/demoData";
import { DOMAIN_LIST, getDomainConfig, type AiDomainId } from "@/lib/domains";
import type { IdeaConstraints } from "@/lib/types";

interface IdeaComposerProps {
  presets: PresetDefinition[];
  selectedPresetKey: string | null;
  prompt: string;
  activeDomain: AiDomainId;
  autoDetectedDomain: AiDomainId;
  isDomainOverridden: boolean;
  allowCrossDomain: boolean;
  constraints: IdeaConstraints;
  isRunning: boolean;
  error: string | null;
  onSelectPreset: (preset: PresetDefinition) => void;
  onSelectDomain: (domain: AiDomainId | null) => void;
  onToggleCrossDomain: (allow: boolean) => void;
  onPromptChange: (value: string) => void;
  onConstraintsChange: (next: IdeaConstraints) => void;
  onRunLive: () => void;
}

export default function IdeaComposer({
  presets,
  selectedPresetKey,
  prompt,
  activeDomain,
  autoDetectedDomain,
  isDomainOverridden,
  allowCrossDomain,
  constraints,
  isRunning,
  error,
  onSelectPreset,
  onSelectDomain,
  onToggleCrossDomain,
  onPromptChange,
  onConstraintsChange,
  onRunLive,
}: IdeaComposerProps) {
  const [showConstraints, setShowConstraints] = useState(false);
  const activeCfg = getDomainConfig(activeDomain);
  const autoCfg = getDomainConfig(autoDetectedDomain);

  return (
    <section className="border-b border-[#1E2942] bg-[#0B101D]">
      <div className="mx-auto max-w-[1360px] px-6 py-8">
        <div className="max-w-3xl">
          <p className="text-xs font-mono text-[#60A5FA] tracking-wide mb-2">
            ArXynth · All-AI Cross-Paper &amp; Cross-Domain Synthesis · Adversarial Novelty Vetting
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 leading-tight">
            Turn any AI research idea into vetted cross-domain combinations
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
            Searches arXiv, Semantic Scholar, and OpenAlex across 12 AI domains, extracts v2 grounded
            mechanism and limitation facets with offsets, surfaces high-signal cross-domain jumps
            inside each domain&apos;s Goldilocks band, kills trivial or untestable leads, and watches new
            arrivals daily.
          </p>
        </div>

        {/* 8 Runnable Domain Presets Gallery */}
        <div className="mt-6">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-medium text-slate-300">
              Instant Precomputed Domain Presets (click to inspect, or run live):
            </span>
            <span className="text-xs font-mono text-slate-500 hidden sm:inline">
              8 AI domains · free-text always primary
            </span>
          </div>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2"
            role="group"
            aria-label="AI domain presets"
          >
            {presets.map((preset) => {
              const active = selectedPresetKey === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`text-left px-3.5 py-2.5 rounded-md border transition-colors cursor-pointer ${
                    active
                      ? "bg-[#15203A] border-[#3B82F6] text-white"
                      : "bg-[#0D1322] border-[#1E2942] text-slate-300 hover:border-slate-600 hover:text-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wide text-[#60A5FA]">
                      {preset.domainLabel}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {preset.result.shippedCombos.length} lead
                      {preset.result.shippedCombos.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-medium leading-snug text-slate-100 line-clamp-2">
                    {preset.shortDesc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Idea Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRunLive();
          }}
          className="mt-6 space-y-4"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="idea-prompt" className="text-xs font-medium text-slate-300">
                Research idea (free text across any AI domain)
              </label>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="text-slate-400">
                  {isDomainOverridden ? "Override:" : "Auto-detected:"}{" "}
                  <strong className="text-[#60A5FA]">{activeCfg.label}</strong>
                </span>
                {isDomainOverridden && (
                  <button
                    type="button"
                    onClick={() => onSelectDomain(null)}
                    className="text-[11px] text-slate-400 underline hover:text-white cursor-pointer"
                  >
                    Reset ({autoCfg.shortLabel})
                  </button>
                )}
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-slate-400">
                  Goldilocks [{activeCfg.goldilocksMin.toFixed(2)}–{activeCfg.goldilocksMax.toFixed(2)}]
                </span>
              </div>
            </div>
            <textarea
              id="idea-prompt"
              rows={2}
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              placeholder="Describe any AI research bottleneck (LLMs, Agents, Video, Music, 3D, Image, Speech, Robotics, Systems)..."
              className="w-full rounded-md border border-[#243252] bg-[#07090F] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          {/* 12-Domain Picker + Cross-Domain Toggle */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                Target domain (auto-detected, click any chip to override):
              </span>
              <button
                type="button"
                onClick={() => onToggleCrossDomain(!allowCrossDomain)}
                aria-pressed={allowCrossDomain}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded border transition-colors cursor-pointer ${
                  allowCrossDomain
                    ? "border-[#DC2626]/60 bg-[#3B1219]/60 text-red-100"
                    : "border-[#1E2942] bg-[#0D1322] text-slate-400 hover:text-slate-200"
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                <span>Cross-Domain Jumps: {allowCrossDomain ? "ON" : "OFF"}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Domain selector">
              {DOMAIN_LIST.map((dom) => {
                const selected = activeDomain === dom.id;
                return (
                  <button
                    key={dom.id}
                    type="button"
                    onClick={() => onSelectDomain(dom.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? "bg-[#172554] border-[#3B82F6] text-white"
                        : "bg-[#0D1322] border-[#1E2942] text-slate-400 hover:border-slate-600 hover:text-slate-200"
                    }`}
                  >
                    {dom.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowConstraints((v) => !v)}
              aria-expanded={showConstraints}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#60A5FA] shrink-0" />
              <span>Constraints (optional)</span>
              {showConstraints ? (
                <ChevronUp className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              )}
            </button>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
              <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
                Hard cap: 6 Flash calls / live run
              </span>
              <button
                type="submit"
                disabled={isRunning || prompt.trim().length < 5}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="h-4 w-4 shrink-0" />
                <span>{isRunning ? "Searching & Synthesizing..." : "Run Live Gemini Pipeline"}</span>
              </button>
            </div>
          </div>

          {showConstraints && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[#1E2942]">
              <div>
                <label htmlFor="c-dataset" className="block text-xs text-slate-400 mb-1">
                  Dataset / Benchmark
                </label>
                <input
                  id="c-dataset"
                  type="text"
                  value={constraints.datasetConstraint}
                  onChange={(e) =>
                    onConstraintsChange({ ...constraints, datasetConstraint: e.target.value })
                  }
                  placeholder={`e.g., ${activeCfg.benchmarks.slice(0, 3).join(", ")}`}
                  className="w-full rounded-md border border-[#243252] bg-[#07090F] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="c-compute" className="block text-xs text-slate-400 mb-1">
                  Compute Budget
                </label>
                <input
                  id="c-compute"
                  type="text"
                  value={constraints.computeConstraint}
                  onChange={(e) =>
                    onConstraintsChange({ ...constraints, computeConstraint: e.target.value })
                  }
                  placeholder={`e.g., ${activeCfg.defaultCompute}`}
                  className="w-full rounded-md border border-[#243252] bg-[#07090F] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="c-must-use" className="block text-xs text-slate-400 mb-1">
                  Must Use
                </label>
                <input
                  id="c-must-use"
                  type="text"
                  value={constraints.mustUse}
                  onChange={(e) => onConstraintsChange({ ...constraints, mustUse: e.target.value })}
                  placeholder={`e.g., ${activeCfg.disjointnessSignals.slice(0, 2).join(", ")}`}
                  className="w-full rounded-md border border-[#243252] bg-[#07090F] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="c-must-avoid" className="block text-xs text-slate-400 mb-1">
                  Must Avoid
                </label>
                <input
                  id="c-must-avoid"
                  type="text"
                  value={constraints.mustAvoid}
                  onChange={(e) =>
                    onConstraintsChange({ ...constraints, mustAvoid: e.target.value })
                  }
                  placeholder="e.g., multi-week pretraining"
                  className="w-full rounded-md border border-[#243252] bg-[#07090F] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
                />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#991B1B] bg-[#450A0A]/50 px-4 py-3 text-xs text-red-200"
            >
              {error}
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
