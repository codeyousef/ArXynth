import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { createEmptyBudgetCounter, getPacificDateKey } from "../budget";
import type {
  AlertRecord,
  BudgetCounterRecord,
  ComboRecord,
  IdeaRunResult,
  LlmCallLogRecord,
  PaperRecord,
  WatchRecord,
} from "../types";

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned.length > 0 ? cleaned : `doc_${Date.now()}`;
}

function truncateStr(val: string | undefined, maxLen: number, fallback = ""): string {
  const s = (val ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function sanitizePaperPayload(paper: PaperRecord): Record<string, unknown> {
  const id = sanitizeFirestoreId(paper.id);
  const payload: Record<string, unknown> = {
    id,
    title: truncateStr(paper.title, 500, "Untitled 3D Paper"),
    abstract: truncateStr(paper.abstract, 6000, "Abstract unavailable for this arXiv entry."),
    authors: (paper.authors ?? []).slice(0, 40).map((a) => truncateStr(a, 120)),
    publishedDate: truncateStr(paper.publishedDate, 40, "2026-01-01"),
    source: paper.source,
    url: truncateStr(paper.url, 500, "https://arxiv.org"),
    categories: (paper.categories ?? []).slice(0, 20).map((c) => truncateStr(c, 40)),
    citationCount: Math.max(0, Math.min(1000000, Math.floor(paper.citationCount || 0))),
    references: (paper.references ?? []).slice(0, 100).map((r) => truncateStr(r, 80)),
    cachedAt: truncateStr(paper.cachedAt || new Date().toISOString(), 64),
  };
  if (paper.arxivId) payload.arxivId = truncateStr(paper.arxivId, 64);
  if (paper.facets) payload.facets = paper.facets;
  if (paper.facetModel) payload.facetModel = truncateStr(paper.facetModel, 80);
  return payload;
}

export async function getCachedPaper(paperId: string): Promise<PaperRecord | null> {
  const id = sanitizeFirestoreId(paperId);
  try {
    const snap = await getDoc(doc(db, "papers", id));
    if (!snap.exists()) return null;
    return snap.data() as PaperRecord;
  } catch (err) {
    console.warn("Firestore getCachedPaper warning:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function savePaper(paper: PaperRecord): Promise<void> {
  const payload = sanitizePaperPayload(paper);
  const id = payload.id as string;
  try {
    await setDoc(doc(db, "papers", id), payload);
  } catch (err) {
    console.warn("Firestore savePaper warning:", err instanceof Error ? err.message : String(err));
  }
}

export async function saveCombo(combo: ComboRecord): Promise<void> {
  const id = sanitizeFirestoreId(combo.id);
  const payload: Record<string, unknown> = {
    id,
    ideaId: sanitizeFirestoreId(combo.ideaId),
    ideaHash: sanitizeFirestoreId(combo.ideaHash),
    title: truncateStr(combo.title, 300, "Candidate 3D Combination"),
    paperAId: truncateStr(combo.paperAId, 128, "paper_a"),
    paperATitle: truncateStr(combo.paperATitle, 500, "Paper A"),
    paperBId: truncateStr(combo.paperBId, 128, "paper_b"),
    paperBTitle: truncateStr(combo.paperBTitle, 500, "Paper B"),
    hypothesis: truncateStr(combo.hypothesis, 2500, "Testable cross-paper hypothesis."),
    whyAuthorsMissedIt: truncateStr(combo.whyAuthorsMissedIt, 2000),
    predictedUpside: truncateStr(combo.predictedUpside, 1000),
    cheapestDecisiveTest: truncateStr(combo.cheapestDecisiveTest, 1500),
    experimentSkeleton: truncateStr(combo.experimentSkeleton, 2500),
    killCriteria: truncateStr(combo.killCriteria, 1000),
    mechanismQuoteA: truncateStr(combo.mechanismQuoteA, 1000),
    limitationQuoteB: truncateStr(combo.limitationQuoteB, 1000),
    wholePaperCosine: Math.max(-1, Math.min(1, Number(combo.wholePaperCosine) || 0)),
    mechLimSimilarity: Math.max(-1, Math.min(1, Number(combo.mechLimSimilarity) || 0)),
    citationDisjoint: Boolean(combo.citationDisjoint),
    rubric: combo.rubric,
    adversary: combo.adversary,
    noveltyReport: combo.noveltyReport,
    status: combo.status === "shipped" ? "shipped" : "killed",
    killReasons: (combo.killReasons ?? []).slice(0, 12).map((r) => truncateStr(r, 300)),
    modelUsed: truncateStr(combo.modelUsed, 80, "gemini-3.8-flash"),
    createdAt: truncateStr(combo.createdAt || new Date().toISOString(), 64),
  };

  try {
    await setDoc(doc(db, "combos", id), payload);
  } catch (err) {
    console.warn("Firestore saveCombo warning:", err instanceof Error ? err.message : String(err));
  }
}

export async function saveIdeaRun(run: IdeaRunResult): Promise<void> {
  const id = sanitizeFirestoreId(run.ideaId);
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    id,
    ideaHash: sanitizeFirestoreId(run.ideaHash),
    prompt: truncateStr(run.prompt, 1000, "3D generation research idea"),
    datasetConstraint: truncateStr(run.constraints.datasetConstraint, 200),
    computeConstraint: truncateStr(run.constraints.computeConstraint, 200),
    mustUse: truncateStr(run.constraints.mustUse, 200),
    mustAvoid: truncateStr(run.constraints.mustAvoid, 200),
    expandedQueries: (run.expandedQueries ?? []).slice(0, 12).map((q) => truncateStr(q, 200)),
    sourceStatus: run.sourceStatus,
    funnel: run.funnel,
    comboIds: [...run.shippedCombos, ...run.killedCombos]
      .slice(0, 20)
      .map((c) => sanitizeFirestoreId(c.id)),
    createdAt: truncateStr(run.createdAt || now, 64),
    updatedAt: truncateStr(now, 64),
  };
  if (run.presetKey) payload.presetKey = truncateStr(run.presetKey, 64);

  try {
    await setDoc(doc(db, "ideas", id), payload);
  } catch (err) {
    console.warn("Firestore saveIdeaRun warning:", err instanceof Error ? err.message : String(err));
  }
}

export async function findCachedIdeaByHash(
  ideaHash: string
): Promise<{ idea: Record<string, unknown>; combos: ComboRecord[] } | null> {
  const cleanHash = sanitizeFirestoreId(ideaHash);
  try {
    const q = query(collection(db, "ideas"), where("ideaHash", "==", cleanHash), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const idea = snap.docs[0].data() as Record<string, unknown>;

    const comboQ = query(collection(db, "combos"), where("ideaHash", "==", cleanHash), limit(10));
    const comboSnap = await getDocs(comboQ);
    const combos = comboSnap.docs.map((d) => d.data() as ComboRecord);
    if (combos.length === 0) return null;
    return { idea, combos };
  } catch (err) {
    console.warn("Firestore findCachedIdeaByHash warning:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function logLlmCall(entry: Omit<LlmCallLogRecord, "id">): Promise<LlmCallLogRecord> {
  const id = sanitizeFirestoreId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const record: LlmCallLogRecord = {
    id,
    timestamp: truncateStr(entry.timestamp || new Date().toISOString(), 64),
    route: truncateStr(entry.route, 120, "/api/pipeline"),
    stage: truncateStr(entry.stage, 80, "inference"),
    model: truncateStr(entry.model, 80, "gemini-3.5-flash-lite"),
    fallbackUsed: Boolean(entry.fallbackUsed),
    inputTokens: Math.max(0, Math.min(1000000, Math.floor(entry.inputTokens || 0))),
    outputTokens: Math.max(0, Math.min(1000000, Math.floor(entry.outputTokens || 0))),
    totalTokens: Math.max(0, Math.min(2000000, Math.floor(entry.totalTokens || 0))),
    latencyMs: Math.max(0, Math.min(600000, Math.floor(entry.latencyMs || 0))),
    status: entry.status,
    ...(entry.errorMessage ? { errorMessage: truncateStr(entry.errorMessage, 500) } : {}),
  };

  try {
    await setDoc(doc(db, "llm_call_logs", id), record);
  } catch (err) {
    console.error("Failed to write llm_call_logs:", err instanceof Error ? err.message : String(err));
  }
  return record;
}

export async function listLlmCallLogs(maxItems = 80): Promise<LlmCallLogRecord[]> {
  try {
    const q = query(
      collection(db, "llm_call_logs"),
      where("status", "in", ["ok", "error", "fallback_ok", "budget_blocked"]),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const logs = snap.docs.map((d) => d.data() as LlmCallLogRecord);
    logs.sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));
    return logs;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "llm_call_logs");
  }
}

export async function getTodayBudgetCounter(): Promise<BudgetCounterRecord> {
  const datePacific = getPacificDateKey();
  const id = sanitizeFirestoreId(`budget_${datePacific}`);
  try {
    const snap = await getDoc(doc(db, "budget_counters", id));
    if (snap.exists()) {
      return snap.data() as BudgetCounterRecord;
    }
    const empty = createEmptyBudgetCounter(datePacific);
    await setDoc(doc(db, "budget_counters", id), empty);
    return empty;
  } catch (err) {
    console.warn("Firestore getTodayBudgetCounter warning:", err instanceof Error ? err.message : String(err));
    return createEmptyBudgetCounter(datePacific);
  }
}

export async function saveBudgetCounter(counter: BudgetCounterRecord): Promise<void> {
  const id = sanitizeFirestoreId(counter.id);
  const payload = {
    id,
    datePacific: truncateStr(counter.datePacific, 20),
    flashPrimaryUsed: Math.max(0, Math.min(1000, Math.floor(counter.flashPrimaryUsed))),
    flashFallbackUsed: Math.max(0, Math.min(1000, Math.floor(counter.flashFallbackUsed))),
    litePrimaryUsed: Math.max(0, Math.min(10000, Math.floor(counter.litePrimaryUsed))),
    liteFallbackUsed: Math.max(0, Math.min(10000, Math.floor(counter.liteFallbackUsed))),
    embedCallsUsed: Math.max(0, Math.min(50000, Math.floor(counter.embedCallsUsed || 0))),
    updatedAt: truncateStr(new Date().toISOString(), 64),
  };
  try {
    await setDoc(doc(db, "budget_counters", id), payload);
  } catch (err) {
    console.warn("Firestore saveBudgetCounter warning:", err instanceof Error ? err.message : String(err));
  }
}

export async function saveWatch(watch: WatchRecord): Promise<WatchRecord> {
  const id = sanitizeFirestoreId(watch.id);
  const payload: WatchRecord = {
    id,
    ideaId: sanitizeFirestoreId(watch.ideaId),
    label: truncateStr(watch.label, 200, "3D Research Watch"),
    queries: (watch.queries ?? []).slice(0, 20).map((q) => truncateStr(q, 200)),
    comboIds: (watch.comboIds ?? []).slice(0, 20).map((c) => sanitizeFirestoreId(c)),
    fingerprints: (watch.fingerprints ?? []).slice(0, 20),
    active: Boolean(watch.active),
    ...(watch.lastCheckedAt ? { lastCheckedAt: truncateStr(watch.lastCheckedAt, 64) } : {}),
    ...(typeof watch.lastResultCount === "number"
      ? { lastResultCount: Math.max(0, Math.min(500, Math.floor(watch.lastResultCount))) }
      : {}),
    createdAt: truncateStr(watch.createdAt || new Date().toISOString(), 64),
  };
  try {
    await setDoc(doc(db, "watches", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `watches/${id}`);
  }
  return payload;
}

export async function listWatches(maxItems = 30): Promise<WatchRecord[]> {
  try {
    const q = query(collection(db, "watches"), where("active", "in", [true, false]), limit(maxItems));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as WatchRecord);
    items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return items;
  } catch (err) {
    console.warn("Firestore listWatches warning:", err instanceof Error ? err.message : String(err));
    return [];
  }
}

export async function saveAlert(alert: AlertRecord): Promise<AlertRecord> {
  const id = sanitizeFirestoreId(alert.id);
  const payload: AlertRecord = {
    id,
    watchId: sanitizeFirestoreId(alert.watchId),
    comboId: sanitizeFirestoreId(alert.comboId),
    comboTitle: truncateStr(alert.comboTitle, 300, "Watched Combination"),
    paperId: truncateStr(alert.paperId, 128, "paper_new"),
    paperTitle: truncateStr(alert.paperTitle, 500, "Arriving 3D Paper"),
    paperUrl: truncateStr(alert.paperUrl, 500, "https://arxiv.org"),
    classification: alert.classification,
    evidenceQuote: truncateStr(alert.evidenceQuote, 1500, "Quoted evidence unavailable."),
    rationale: truncateStr(alert.rationale, 1500, "Automated watch classification."),
    simulated: Boolean(alert.simulated),
    createdAt: truncateStr(alert.createdAt || new Date().toISOString(), 64),
  };
  try {
    await setDoc(doc(db, "alerts", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `alerts/${id}`);
  }
  return payload;
}

export async function listAlerts(maxItems = 40): Promise<AlertRecord[]> {
  try {
    const q = query(
      collection(db, "alerts"),
      where("classification", "in", ["strengthens", "kills", "already-done", "irrelevant"]),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as AlertRecord);
    items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return items;
  } catch (err) {
    console.warn("Firestore listAlerts warning:", err instanceof Error ? err.message : String(err));
    return [];
  }
}

export async function checkFirestoreHealth(): Promise<boolean> {
  try {
    await getDoc(doc(db, "test", "connection"));
    return true;
  } catch {
    return false;
  }
}
