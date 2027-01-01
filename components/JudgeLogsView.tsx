"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import TopNav from "./TopNav";
import { safeParseJson } from "@/lib/http";
import type { BudgetCounterRecord, LlmCallLogRecord } from "@/lib/types";

interface HealthFlags {
  ok: boolean;
  geminiConfigured: boolean;
  firestoreConnected: boolean;
  arxivReachable: boolean;
  cronSecretConfigured: boolean;
  semanticScholarKeyConfigured: boolean;
  openAlexKeyConfigured: boolean;
}

interface JudgeLogsViewProps {
  initialLogs: LlmCallLogRecord[];
  initialBudget: BudgetCounterRecord;
  initialHealth: HealthFlags;
}

export default function JudgeLogsView({
  initialLogs,
  initialBudget,
  initialHealth,
}: JudgeLogsViewProps) {
  const [logs, setLogs] = useState<LlmCallLogRecord[]>(initialLogs);
  const [budget, setBudget] = useState<BudgetCounterRecord>(initialBudget);
  const [health, setHealth] = useState<HealthFlags>(initialHealth);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const [logsRes, healthRes] = await Promise.all([
        fetch("/api/logs"),
        fetch("/api/health"),
      ]);
      if (logsRes.ok) {
        const d = await safeParseJson<{
          logs?: LlmCallLogRecord[];
          budget?: BudgetCounterRecord;
        }>(logsRes);
        setLogs(d.logs || []);
        if (d.budget) setBudget(d.budget);
      }
      if (healthRes.ok) {
        setHealth(await safeParseJson<HealthFlags>(healthRes));
      }
    } catch {
      // Preserve last known logs/health if transient proxy error occurs
    } finally {
      setRefreshing(false);
    }
  };

  const healthEntries = Object.entries(health) as Array<[keyof HealthFlags, boolean]>;

  return (
    <div className="min-h-screen flex flex-col bg-[#07090F] text-slate-100">
      <TopNav activeTab="logs" />

      <main className="flex-1 mx-auto w-full max-w-[1360px] px-6 py-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#1E2942] pb-6">
          <div>
            <p className="text-xs font-mono text-[#60A5FA] mb-1">
              Read-Only Judge Verification · Firestore Append-Only Audit Log
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Runtime Gemini API Logs &amp; Budget Guard
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              Every live Gemini call (query expansion, batched facets, embeddings, synthesis, adversary, and watch classification) is recorded immutably in Firestore <code className="font-mono text-xs text-slate-100">llm_call_logs</code>.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#12192B] hover:bg-[#1A243D] border border-[#243252] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Refreshing..." : "Refresh Logs"}</span>
          </button>
        </div>

        {/* Budget Counters (Midnight Pacific Reset) */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-base font-semibold text-white">
              Daily Pacific Budget Counters ({budget.datePacific})
            </h2>
            <span className="text-xs font-mono text-slate-400">
              Resets 00:00 America/Los_Angeles · Per-run Flash hard cap: 6
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-px bg-[#1E2942] border border-[#1E2942] rounded-md overflow-hidden">
            <div className="bg-[#0D1322] p-4">
              <div className="text-xs text-slate-400">Flash Primary (3.8-flash)</div>
              <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-white">
                {budget.flashPrimaryUsed}
                <span className="text-xs font-normal text-slate-400"> / 18 reserve</span>
              </div>
            </div>
            <div className="bg-[#0D1322] p-4">
              <div className="text-xs text-slate-400">Flash Fallback (3.6-flash)</div>
              <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-white">
                {budget.flashFallbackUsed}
                <span className="text-xs font-normal text-slate-400"> / 18 reserve</span>
              </div>
            </div>
            <div className="bg-[#0D1322] p-4">
              <div className="text-xs text-slate-400">Lite Primary (3.5-flash-lite)</div>
              <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-white">
                {budget.litePrimaryUsed}
                <span className="text-xs font-normal text-slate-400"> / 450 reserve</span>
              </div>
            </div>
            <div className="bg-[#0D1322] p-4">
              <div className="text-xs text-slate-400">Lite Fallback (3.1-flash-lite)</div>
              <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-white">
                {budget.liteFallbackUsed}
                <span className="text-xs font-normal text-slate-400"> / 450 reserve</span>
              </div>
            </div>
            <div className="bg-[#0D1322] p-4">
              <div className="text-xs text-slate-400">Embedding Batches</div>
              <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-[#60A5FA]">
                {budget.embedCallsUsed || 0}
              </div>
            </div>
          </div>
        </section>

        {/* Health Booleans */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            /api/health Live Booleans
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {healthEntries.map(([key, val]) => (
              <div
                key={key}
                className="rounded-md border border-[#1E2942] bg-[#0D1322] px-3.5 py-3"
              >
                <div className="text-[11px] font-mono text-slate-400 break-words">{key}</div>
                <div
                  className={`mt-1 text-sm font-mono font-semibold ${
                    val ? "text-[#60A5FA]" : "text-[#F87171]"
                  }`}
                >
                  {val ? "true" : "false"}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Runtime LLM Calls Table */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Recent Runtime Gemini Calls ({logs.length})
          </h2>

          <div className="overflow-x-auto rounded-md border border-[#1E2942] bg-[#0D1322]">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-[#1E2942] bg-[#090D18] text-slate-400">
                  <th className="px-4 py-3 font-medium">Timestamp (UTC)</th>
                  <th className="px-4 py-3 font-medium">Route</th>
                  <th className="px-4 py-3 font-medium">Stage</th>
                  <th className="px-4 py-3 font-medium">Model</th>
                  <th className="px-4 py-3 font-medium text-right">Tokens</th>
                  <th className="px-4 py-3 font-medium text-right">Latency</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2942] tabular-nums">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400 font-sans">
                      No Gemini calls logged yet. Run the live pipeline or watch simulator to verify runtime calls.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#12192B]/60">
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {log.timestamp.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="px-4 py-3 text-slate-200 whitespace-nowrap">{log.route}</td>
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{log.stage}</td>
                      <td className="px-4 py-3 text-white whitespace-nowrap">
                        {log.model}
                        {log.fallbackUsed ? " (fallback)" : ""}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-200">{log.totalTokens}</td>
                      <td className="px-4 py-3 text-right text-slate-300">{log.latencyMs} ms</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={
                            log.status === "ok"
                              ? "text-[#60A5FA]"
                              : log.status === "fallback_ok"
                                ? "text-amber-300"
                                : "text-[#F87171]"
                          }
                        >
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
