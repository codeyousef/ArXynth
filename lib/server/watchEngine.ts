import { z } from "zod";
import { sliceCronBatch } from "../cronAuth";
import { sanitizeNoveltyLanguage } from "../citations";
import { getDomainConfig, type AiDomainId } from "../domains";
import type { AlertClassification, AlertRecord, ComboFingerprint, WatchRecord } from "../types";
import {
  listWatches,
  sanitizeFirestoreId,
  saveAlert,
  saveWatch,
} from "./firestoreRepo";
import { callGeminiStructured, initRunBudgetState, type RunBudgetState } from "./geminiClient";
import { searchArxiv } from "./paperSearch";

const ClassificationSchema = z.object({
  classification: z.enum(["strengthens", "kills", "already-done", "irrelevant"]),
  evidenceQuote: z.string().min(10).max(1200),
  rationale: z.string().min(10).max(1200),
});

export async function classifyPaperAgainstFingerprint(params: {
  route: string;
  watchId: string;
  domain?: AiDomainId;
  fingerprint: ComboFingerprint;
  paper: {
    paperId: string;
    paperTitle: string;
    paperUrl: string;
    abstract: string;
  };
  simulated: boolean;
  budgetState: RunBudgetState;
}): Promise<AlertRecord> {
  const domainLabel = getDomainConfig(params.domain).label;

  const res = await callGeminiStructured<{
    classification: AlertClassification;
    evidenceQuote: string;
    rationale: string;
  }>({
    route: params.route,
    stage: params.simulated ? "watch_simulator_classify" : "watch_cron_classify",
    tier: "lite",
    budgetState: params.budgetState,
    systemInstruction: `You are an ArXynth AI research watch monitor (${domainLabel}). Classify an arriving paper against a watched cross-paper combination as exactly one of: 'strengthens' (provides new tool/evidence making the combination easier or stronger), 'kills' (demonstrates the mechanism fails on the target setting), 'already-done' (explicitly implements and evaluates the proposed combination), or 'irrelevant'. Extract a verbatim evidenceQuote from the arriving abstract. Return strict JSON.`,
    prompt: `WATCHED COMBINATION (${domainLabel}):
Title: ${params.fingerprint.comboTitle}
Hypothesis Summary: ${params.fingerprint.hypothesisSummary}
Mechanism Terms: ${params.fingerprint.mechanismTerms.join(", ")}
Limitation Terms: ${params.fingerprint.limitationTerms.join(", ")}

ARRIVING PAPER:
ID: ${params.paper.paperId}
Title: ${params.paper.paperTitle}
Abstract: ${params.paper.abstract.slice(0, 1800)}`,
    schema: {
      type: "object",
      properties: {
        classification: {
          type: "string",
          enum: ["strengthens", "kills", "already-done", "irrelevant"],
        },
        evidenceQuote: { type: "string" },
        rationale: { type: "string" },
      },
      required: ["classification", "evidenceQuote", "rationale"],
    },
  });

  const parsed = res.ok && res.data ? ClassificationSchema.safeParse(res.data) : null;

  const classification: AlertClassification = parsed?.success
    ? parsed.data.classification
    : "irrelevant";
  const evidenceQuote = parsed?.success
    ? parsed.data.evidenceQuote
    : params.paper.abstract.slice(0, 260);
  const rationale = parsed?.success
    ? sanitizeNoveltyLanguage(parsed.data.rationale)
    : `Fallback classification (Gemini response unavailable: ${res.error || "unknown"}).`;

  const alert: AlertRecord = {
    id: sanitizeFirestoreId(`alert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    watchId: params.watchId,
    domain: params.domain,
    comboId: params.fingerprint.comboId,
    comboTitle: params.fingerprint.comboTitle,
    paperId: params.paper.paperId,
    paperTitle: params.paper.paperTitle,
    paperUrl: params.paper.paperUrl,
    classification,
    evidenceQuote,
    rationale,
    simulated: params.simulated,
    createdAt: new Date().toISOString(),
  };

  await saveAlert(alert);
  return alert;
}

export async function runWatchBatchCheck(params: {
  route: string;
  watchId?: string;
  offset?: number;
  maxWatches?: number;
}): Promise<{
  checkedWatches: number;
  totalActiveWatches: number;
  nextOffset: number | null;
  papersScanned: number;
  alertsCreated: AlertRecord[];
}> {
  const allWatches = await listWatches(40);
  const activeWatches = params.watchId
    ? allWatches.filter((w) => w.id === params.watchId)
    : allWatches.filter((w) => w.active);

  const sliced = sliceCronBatch(activeWatches, params.offset ?? 0, params.maxWatches ?? 2);
  const budgetState = await initRunBudgetState();

  let papersScanned = 0;
  const alertsCreated: AlertRecord[] = [];

  for (const watch of sliced.batch) {
    const domainCfg = getDomainConfig(watch.domain);
    const watchQueries = Array.isArray(watch.queries) ? watch.queries : [];
    const watchFingerprints = Array.isArray(watch.fingerprints) ? watch.fingerprints : [];
    const watchComboIds = Array.isArray(watch.comboIds) ? watch.comboIds : [];
    const queryText = watchQueries[0] || domainCfg.queryTemplates[0];
    const arxivRes = await searchArxiv(
      queryText,
      4,
      "submittedDate",
      domainCfg.arxivCategories,
      watch.domain
    );
    papersScanned += arxivRes.papers.length;

    const topFingerprint: ComboFingerprint = watchFingerprints[0] || {
      comboId: watchComboIds[0] || "combo_watched",
      comboTitle: watch.label || "Watched research lead",
      paperAId: "paper_a",
      paperBId: "paper_b",
      mechanismTerms: watchQueries.slice(0, 3),
      limitationTerms: domainCfg.disjointnessSignals.slice(0, 2),
      hypothesisSummary: watch.label || "Watched research lead",
    };

    // Classify top 2 most recent arXiv papers per watch slice to avoid cron timeout
    for (const paper of arxivRes.papers.slice(0, 2)) {
      const alert = await classifyPaperAgainstFingerprint({
        route: params.route,
        watchId: watch.id,
        domain: watch.domain,
        fingerprint: topFingerprint,
        paper: {
          paperId: paper.id,
          paperTitle: paper.title,
          paperUrl: paper.url,
          abstract: paper.abstract,
        },
        simulated: false,
        budgetState,
      });
      alertsCreated.push(alert);
    }

    const updatedWatch: WatchRecord = {
      ...watch,
      lastCheckedAt: new Date().toISOString(),
      lastResultCount: arxivRes.papers.length,
    };
    await saveWatch(updatedWatch);
  }

  return {
    checkedWatches: sliced.batch.length,
    totalActiveWatches: activeWatches.length,
    nextOffset: sliced.nextOffset,
    papersScanned,
    alertsCreated,
  };
}
