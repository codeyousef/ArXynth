import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { createEmptyBudgetCounter, getPacificDateKey } from "../budget";
import {
  FACET_SCHEMA_VERSION,
  type AlertRecord,
  type BudgetCounterRecord,
  type ComboRecord,
  type IdeaRunResult,
  type LlmCallLogRecord,
  type PaperRecord,
  type WatchRecord,
} from "../types";

export const PAPER_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7-day stale refresh policy

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned.length > 0 ? cleaned : `doc_${Date.now()}`;
}

function truncateStr(val: string | undefined, maxLen: number, fallback = ""): string {
  const s = (val ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function isPaperCacheFresh(paper: PaperRecord | null, nowMs = Date.now()): boolean {
  if (!paper) return false;
  if (!paper.facets?.mechanism || !paper.facets.statedLimitation) return false;
  if (paper.facetSchemaVersion !== FACET_SCHEMA_VERSION) return false;
  const cachedMs = Date.parse(paper.cachedAt || "");
  if (Number.isNaN(cachedMs)) return false;
  return nowMs - cachedMs < PAPER_CACHE_TTL_MS;
}

function sanitizePaperPayload(paper: PaperRecord): Record<string, unknown> {
  const id = sanitizeFirestoreId(paper.id);
  const payload: Record<string, unknown> = {
    id,
    title: truncateStr(paper.title, 500, "Untitled AI Paper"),
    abstract: truncateStr(paper.abstract, 6000, "Abstract unavailable for this entry."),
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
  if (paper.doi) payload.doi = truncateStr(paper.doi, 120);
  if (paper.s2PaperId) payload.s2PaperId = truncateStr(paper.s2PaperId, 80);
  if (paper.openAlexId) payload.openAlexId = truncateStr(paper.openAlexId, 80);
  if (paper.domain) payload.domain = truncateStr(paper.domain, 40);
  if (paper.codeUrl) payload.codeUrl = truncateStr(paper.codeUrl, 500);
  if (paper.license) payload.license = truncateStr(paper.license, 80);
  if (paper.facets) payload.facets = paper.facets;
  if (paper.facetModel) payload.facetModel = truncateStr(paper.facetModel, 80);
  if (paper.facetSchemaVersion) {
    payload.facetSchemaVersion = truncateStr(paper.facetSchemaVersion, 16);
  }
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
    title: truncateStr(combo.title, 300, "Candidate AI Research Combination"),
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

  if (combo.domain) payload.domain = truncateStr(combo.domain, 40);
  if (combo.paperADomain) payload.paperADomain = truncateStr(combo.paperADomain, 40);
  if (combo.paperBDomain) payload.paperBDomain = truncateStr(combo.paperBDomain, 40);
  if (typeof combo.isCrossDomain === "boolean") payload.isCrossDomain = combo.isCrossDomain;
  if (combo.crossDomainJumpLabel) {
    payload.crossDomainJumpLabel = truncateStr(combo.crossDomainJumpLabel, 100);
  }
  if (combo.paperAUrl) payload.paperAUrl = truncateStr(combo.paperAUrl, 500);
  if (combo.paperBUrl) payload.paperBUrl = truncateStr(combo.paperBUrl, 500);
  if (combo.mechanismQuoteOffsetA) payload.mechanismQuoteOffsetA = combo.mechanismQuoteOffsetA;
  if (combo.limitationQuoteOffsetB) payload.limitationQuoteOffsetB = combo.limitationQuoteOffsetB;
  if (typeof combo.authorDisjoint === "boolean") payload.authorDisjoint = combo.authorDisjoint;
  if (combo.pairScoreBreakdown) payload.pairScoreBreakdown = combo.pairScoreBreakdown;

  try {
    await setDoc(doc(db, "combos", id), payload);
  } catch (err) {
    console.warn("Firestore saveCombo warning:", err instanceof Error ? err.message : String(err));
  }
}

export async function getComboById(comboId: string): Promise<ComboRecord | null> {
  const id = sanitizeFirestoreId(comboId);
  try {
    const snap = await getDoc(doc(db, "combos", id));
    if (!snap.exists()) return null;
    return snap.data() as ComboRecord;
  } catch (err) {
    console.warn("Firestore getComboById warning:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function saveIdeaRun(run: IdeaRunResult): Promise<void> {
  const id = sanitizeFirestoreId(run.ideaId);
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    id,
    ideaHash: sanitizeFirestoreId(run.ideaHash),
    domain: truncateStr(run.domain, 40, "llms"),
    prompt: truncateStr(run.prompt, 1000, "AI research idea"),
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
  if (run.autoDetectedDomain) {
    payload.autoDetectedDomain = truncateStr(run.autoDetectedDomain, 40);
  }
  if (typeof run.allowCrossDomain === "boolean") {
    payload.allowCrossDomain = run.allowCrossDomain;
  }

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
      orderBy("timestamp", "desc"),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LlmCallLogRecord);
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
    ...(watch.domain ? { domain: watch.domain } : {}),
    label: truncateStr(watch.label, 200, "AI Research Watch"),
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

export async function updateWatchActive(
  watchId: string,
  active: boolean
): Promise<WatchRecord | null> {
  const id = sanitizeFirestoreId(watchId);
  try {
    const ref = doc(db, "watches", id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    await updateDoc(ref, { active: Boolean(active) });
    return { ...(snap.data() as WatchRecord), active: Boolean(active) };
  } catch (err) {
    console.warn("Firestore updateWatchActive warning:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function deleteWatchById(watchId: string): Promise<boolean> {
  const id = sanitizeFirestoreId(watchId);
  try {
    await deleteDoc(doc(db, "watches", id));
    return true;
  } catch (err) {
    console.warn("Firestore deleteWatchById warning:", err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function listWatches(maxItems = 40): Promise<WatchRecord[]> {
  try {
    const q = query(collection(db, "watches"), orderBy("createdAt", "desc"), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data() as Partial<WatchRecord>;
      return {
        id: raw.id || d.id,
        ideaId: raw.ideaId || "idea_unknown",
        ...(raw.domain ? { domain: raw.domain } : {}),
        label: raw.label || "Saved Research Watch",
        queries: Array.isArray(raw.queries) ? raw.queries : [],
        comboIds: Array.isArray(raw.comboIds) ? raw.comboIds : [],
        fingerprints: Array.isArray(raw.fingerprints) ? raw.fingerprints : [],
        active: Boolean(raw.active),
        ...(raw.lastCheckedAt ? { lastCheckedAt: raw.lastCheckedAt } : {}),
        ...(typeof raw.lastResultCount === "number"
          ? { lastResultCount: raw.lastResultCount }
          : {}),
        createdAt: raw.createdAt || new Date().toISOString(),
      };
    });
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
    ...(alert.domain ? { domain: alert.domain } : {}),
    comboId: sanitizeFirestoreId(alert.comboId),
    comboTitle: truncateStr(alert.comboTitle, 300, "Watched Combination"),
    paperId: truncateStr(alert.paperId, 128, "paper_new"),
    paperTitle: truncateStr(alert.paperTitle, 500, "Arriving AI Paper"),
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

export async function listAlerts(maxItems = 50): Promise<AlertRecord[]> {
  try {
    const q = query(
      collection(db, "alerts"),
      orderBy("createdAt", "desc"),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AlertRecord);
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
