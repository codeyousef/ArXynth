"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Play, SlidersHorizontal } from "lucide-react";
import type { PresetDefinition } from "@/lib/demoData";
import type { IdeaConstraints } from "@/lib/types";

interface IdeaComposerProps {
  presets: PresetDefinition[];
  selectedPresetKey: string | null;
  prompt: string;
  constraints: IdeaConstraints;
  isRunning: boolean;
  error: string | null;
  onSelectPreset: (preset: PresetDefinition) => void;
  onPromptChange: (value: string) => void;
  onConstraintsChange: (next: IdeaConstraints) => void;
  onRunLive: () => void;
}

export default function IdeaComposer({
  presets,
  selectedPresetKey,
  prompt,
  constraints,
  isRunning,
  error,
  onSelectPreset,
  onPromptChange,
  onConstraintsChange,
  onRunLive,
}: IdeaComposerProps) {
  const [showConstraints, setShowConstraints] = useState(false);

  return (
    <section className="border-b border-[#1E2942] bg-[#0B101D]">
      <div className="mx-auto max-w-[1360px] px-6 py-8">
        <div className="max-w-3xl">
          <p className="text-xs font-mono text-[#60A5FA] tracking-wide mb-2">
            3D Generation Synthesis · Mechanism-to-Limitation Pairing · Adversarial Novelty Vetting
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 leading-tight">
            Turn a 3D generation idea into vetted cross-paper combinations
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
            Searches arXiv, Semantic Scholar, and OpenAlex, extracts grounded mechanism and limitation facets,
            pairs citation-disjoint papers in the Goldilocks similarity band (0.35–0.75), kills trivial or
            untestable leads, and watches new arrivals for signals that strengthen, kill, or supersede your lead.
          </p>
        </div>

        {/* 3D Domain Presets */}
        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="3D generation presets">
          <span className="text-xs font-medium text-slate-400 mr-2">Demo presets:</span>
          {presets.map((preset) => {
            const active = selectedPresetKey === preset.key;
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[#15203A] border-[#3B82F6] text-white"
                    : "bg-[#0D1322] border-[#1E2942] text-slate-300 hover:border-slate-600 hover:text-white"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Main Idea Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRunLive();
          }}
          className="mt-5 space-y-4"
        >
          <div>
            <label htmlFor="idea-prompt" className="block text-xs font-medium text-slate-300 mb-1.5">
              Research idea (3D generation scope)
            </label>
            <textarea
              id="idea-prompt"
              rows={2}
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              placeholder="Describe the 3D generation bottleneck you want to solve..."
              className="w-full rounded-md border border-[#243252] bg-[#07090F] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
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
                  placeholder="e.g., T3Bench, Objaverse, GSO"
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
                  placeholder="e.g., 1x A100 <= 1 day"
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
                  placeholder="e.g., 3DGS, FlexiCubes, UV diffusion"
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
