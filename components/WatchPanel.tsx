"use client";

import { useState } from "react";
import { BellRing, ExternalLink, RefreshCw, Zap } from "lucide-react";
import type { SimulatedArrivalScenario } from "@/lib/demoData";
import { safeParseJson } from "@/lib/http";
import type { AlertRecord, ComboRecord, WatchRecord } from "@/lib/types";

interface WatchPanelProps {
  watches: WatchRecord[];
  alerts: AlertRecord[];
  activeCombos: ComboRecord[];
  simulatedArrivals: SimulatedArrivalScenario[];
  onRefreshData: (nextWatches: WatchRecord[], nextAlerts: AlertRecord[]) => void;
  onSaveCurrentRunToWatch: () => Promise<void>;
}

export default function WatchPanel({
  watches,
  alerts,
  activeCombos,
  simulatedArrivals,
  onRefreshData,
  onSaveCurrentRunToWatch,
}: WatchPanelProps) {
  const [selectedScenarioId, setSelectedScenarioId] = useState(
    simulatedArrivals[0]?.id || ""
  );
  const [selectedComboId, setSelectedComboId] = useState(
    activeCombos[0]?.id || ""
  );
  const [checkingNow, setCheckingNow] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [savingWatch, setSavingWatch] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveCombo =
    activeCombos.find((c) => c.id === selectedComboId) || activeCombos[0];
  const effectiveScenario =
    simulatedArrivals.find((s) => s.id === selectedScenarioId) || simulatedArrivals[0];

  const handleRunWatchCheckNow = async () => {
    setCheckingNow(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/watches/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offset: 0, maxWatches: 2 }),
      });
      const data = await safeParseJson<{
        summary?: {
          checkedWatches?: number;
          papersScanned?: number;
          alertsCreated?: unknown[];
        };
        watches?: WatchRecord[];
        alerts?: AlertRecord[];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(data.error || "Watch check failed.");
      onRefreshData(data.watches || watches, data.alerts || alerts);
      setStatusMsg(
        `Checked ${data.summary?.checkedWatches ?? 0} watch(es), scanned ${data.summary?.papersScanned ?? 0} recent arXiv papers, created ${data.summary?.alertsCreated?.length ?? 0} classified alert(s).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingNow(false);
    }
  };

  const handleSimulateArrival = async () => {
    if (!effectiveScenario || !effectiveCombo) return;
    setSimulating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const watchId = watches[0]?.id || `watch_demo_${effectiveCombo.ideaId}`;
      const res = await fetch("/api/watches/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchId,
          comboId: effectiveCombo.id,
          comboTitle: effectiveCombo.title,
          hypothesisSummary: effectiveCombo.hypothesis,
          mechanismTerms: [effectiveCombo.paperATitle.slice(0, 80)],
          limitationTerms: [effectiveCombo.paperBTitle.slice(0, 80)],
          paperId: effectiveScenario.paperId,
          paperTitle: effectiveScenario.paperTitle,
          paperUrl: effectiveScenario.paperUrl,
          abstract: effectiveScenario.abstract,
        }),
      });
      const data = await safeParseJson<{
        alert?: AlertRecord;
        alerts?: AlertRecord[];
        error?: string;
      }>(res);
      if (!res.ok || !data.alert) throw new Error(data.error || "Simulation failed.");
      onRefreshData(watches, data.alerts || [data.alert, ...alerts]);
      setStatusMsg(
        `Live Gemini Flash-Lite classified arriving paper as "${data.alert.classification}" and logged the call to Firestore.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSimulating(false);
    }
  };

  const handleSaveRun = async () => {
    setSavingWatch(true);
    setErrorMsg(null);
    try {
      await onSaveCurrentRunToWatch();
      setStatusMsg("Saved active shipped combinations and fingerprints to Firestore watch list.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingWatch(false);
    }
  };

  const classificationStyle = (cls: AlertRecord["classification"]) => {
    if (cls === "strengthens") return "text-[#60A5FA]";
    if (cls === "kills") return "text-[#F87171]";
    if (cls === "already-done") return "text-amber-300";
    return "text-slate-400";
  };

  return (
    <section className="mx-auto max-w-[1360px] px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1E2942] pb-6">
        <div className="max-w-2xl">
          <p className="text-xs font-mono text-[#60A5FA] mb-1.5">
            Continuous New-Paper Watch · Daily GitHub Actions Cron · Runtime Gemini Classification
          </p>
          <h2 className="font-display text-2xl font-bold text-white">
            Watch saved leads for papers that strengthen, kill, or supersede them
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            Daily cron jobs hit <code className="font-mono text-xs text-slate-200">POST /api/cron/check-watches</code>{" "}
            with <code className="font-mono text-xs text-slate-200">CRON_SECRET</code> in small arXiv-spaced slices.
            Trigger a live check right now or simulate an arriving arXiv paper below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleSaveRun}
            disabled={savingWatch || activeCombos.length === 0}
            className="px-4 py-2 text-xs font-semibold text-slate-100 bg-[#12192B] hover:bg-[#1A243D] border border-[#243252] rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {savingWatch ? "Saving Watch..." : "Save Active Combos to Watch"}
          </button>

          <button
            type="button"
            onClick={handleRunWatchCheckNow}
            disabled={checkingNow || watches.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingNow ? "animate-spin" : ""}`} />
            <span>{checkingNow ? "Checking arXiv..." : "Run Watch Check Now"}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-md border border-[#1E3A5F] bg-[#0C172B] px-4 py-3 text-xs text-blue-100">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-md border border-[#991B1B] bg-[#450A0A]/50 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Demo Arrival Simulator */}
      <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Demo New-Paper Arrival Simulator (Live Gemini Classifier)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Inject a realistic newly published 3D paper and watch Gemini Flash-Lite classify it live against your combo fingerprint with a verbatim quote.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 shrink-0">Calls /api/watches/simulate</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sim-combo" className="block text-xs text-slate-400 mb-1.5">
              Target Watched Combination
            </label>
            <select
              id="sim-combo"
              value={effectiveCombo?.id || ""}
              onChange={(e) => setSelectedComboId(e.target.value)}
              className="w-full rounded-md border border-[#243252] bg-[#07090F] px-3 py-2.5 text-xs text-slate-100 focus:border-[#3B82F6] focus:outline-none"
            >
              {activeCombos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-paper" className="block text-xs text-slate-400 mb-1.5">
              Simulated Arriving Paper
            </label>
            <select
              id="sim-paper"
              value={effectiveScenario?.id || ""}
              onChange={(e) => setSelectedScenarioId(e.target.value)}
              className="w-full rounded-md border border-[#243252] bg-[#07090F] px-3 py-2.5 text-xs text-slate-100 focus:border-[#3B82F6] focus:outline-none"
            >
              {simulatedArrivals.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {effectiveScenario && (
          <div className="rounded-md border border-[#1E2942] bg-[#07090F] p-4 space-y-1.5">
            <div className="text-xs font-mono text-slate-400">
              {effectiveScenario.paperId} · {effectiveScenario.publishedDate}
            </div>
            <div className="text-sm font-semibold text-slate-100">{effectiveScenario.paperTitle}</div>
            <p className="text-xs text-slate-300 leading-relaxed">{effectiveScenario.abstract}</p>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSimulateArrival}
            disabled={simulating || !effectiveCombo || !effectiveScenario}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{simulating ? "Classifying with Gemini..." : "Simulate New Paper Arrival"}</span>
          </button>
        </div>
      </div>

      {/* Two-Column Watches & Alerts Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Watches */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">
              Saved Firestore Watches ({watches.length})
            </h3>
          </div>

          {watches.length === 0 ? (
            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 text-xs text-slate-400">
              No saved watches yet. Click &ldquo;Save Active Combos to Watch&rdquo; above or &ldquo;Watch This Lead&rdquo; on any combo card to persist fingerprints to Firestore.
            </div>
          ) : (
            <div className="divide-y divide-[#1E2942] border border-[#1E2942] rounded-md bg-[#0D1322]">
              {watches.map((w) => (
                <div key={w.id} className="p-4 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-100">{w.label}</h4>
                    <span className="text-xs font-mono text-[#60A5FA] shrink-0">
                      {w.active ? "Active" : "Paused"}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-400">
                    {w.comboIds.length} combo(s) · {w.queries.length} query fingerprint(s)
                    {w.lastCheckedAt ? ` · Last check ${w.lastCheckedAt.slice(0, 16).replace("T", " ")}` : " · Never checked"}
                  </div>
                  <p className="text-xs text-slate-400 truncate">
                    Queries: {w.queries.join(" / ")}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Classified Alerts Feed */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white inline-flex items-center gap-2">
              <BellRing className="h-4 w-4 text-[#F87171]" />
              <span>Watch Alerts ({alerts.length})</span>
            </h3>
          </div>

          {alerts.length === 0 ? (
            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 text-xs text-slate-400">
              No watch alerts yet. Run the Demo Arrival Simulator or click &ldquo;Run Watch Check Now&rdquo; to classify arriving papers against saved combo fingerprints.
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map((al) => (
                <article key={al.id} className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className={`font-semibold uppercase ${classificationStyle(al.classification)}`}>
                      Signal: {al.classification}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {al.simulated ? "Simulated Arrival" : "Live arXiv Watch"} · {al.createdAt.slice(0, 19).replace("T", " ")}
                    </span>
                  </div>

                  <div>
                    <div className="text-xs text-slate-400">Watched lead: {al.comboTitle}</div>
                    <a
                      href={al.paperUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 text-sm font-semibold text-white hover:text-[#60A5FA] inline-flex items-center gap-1"
                    >
                      {al.paperTitle}
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  </div>

                  <blockquote className="rounded border border-[#1E2942] bg-[#07090F] px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed">
                    &ldquo;{al.evidenceQuote}&rdquo;
                  </blockquote>

                  <p className="text-xs text-slate-300 leading-relaxed">{al.rationale}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
