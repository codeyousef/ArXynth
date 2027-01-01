import type { AiDomainId } from "./domains";

export type PaperSource = "arxiv" | "semantic_scholar" | "openalex";

export const FACET_SCHEMA_VERSION = "v2";

export interface QuoteOffset {
  start: number;
  end: number;
  exactMatch: boolean;
}

export interface PaperFacets {
  problem: string;
  mechanism: string;
  mechanismQuote: string;
  mechanismQuoteOffset?: QuoteOffset;
  representation: string;
  modality?: string;
  architecture?: string;
  dataset: string;
  benchmark?: string;
  metric: string;
  statedLimitation: string;
  limitationQuote: string;
  limitationQuoteOffset?: QuoteOffset;
  compute?: string;
  latency?: string;
  codeAvailability: "public" | "partial" | "none" | "unknown";
  license?: string;
  subCommunity: string;
  inferredDomain?: AiDomainId;
}

export interface PaperRecord {
  id: string;
  arxivId?: string;
  doi?: string;
  s2PaperId?: string;
  openAlexId?: string;
  domain?: AiDomainId;
  title: string;
  abstract: string;
  authors: string[];
  publishedDate: string;
  source: PaperSource;
  url: string;
  categories: string[];
  citationCount: number;
  references: string[];
  codeUrl?: string;
  license?: string;
  facets?: PaperFacets;
  facetModel?: string;
  facetSchemaVersion?: string;
  cachedAt: string;
}

export interface SourceHealthEntry {
  source: PaperSource;
  status: "ok" | "rate_limited_429" | "error" | "skipped";
  count: number;
  note: string;
}

export interface SourceStatusSummary {
  arxiv: SourceHealthEntry;
  semanticScholar: SourceHealthEntry;
  openAlex: SourceHealthEntry;
  degradedToArxivOnly: boolean;
}

export interface PairScoreBreakdown {
  mechLimComponent: number;
  goldilocksComponent: number;
  citationDisjointComponent: number;
  authorDisjointComponent: number;
  subCommunityComponent: number;
  crossDomainBonus: number;
  totalPairScore: number;
}

export interface CandidatePair {
  pairId: string;
  paperA: PaperRecord;
  paperB: PaperRecord;
  paperADomain: AiDomainId;
  paperBDomain: AiDomainId;
  isCrossDomain: boolean;
  wholePaperCosine: number;
  mechLimSimilarity: number;
  inGoldilocksBand: boolean;
  goldilocksBandUsed: [number, number];
  citationDisjoint: boolean;
  authorDisjoint: boolean;
  sharedCitationOverlap: number;
  subCommunityDisjoint: boolean;
  compositePairScore: number;
  scoreBreakdown: PairScoreBreakdown;
}

export interface RubricBreakdown {
  fit: number; // /25
  testability: number; // /20
  noveltySurvival: number; // /20
  goldilocks: number; // /15
  disjointness: number; // /10
  upside: number; // /10
  crossDomainBonus?: number; // +0..4 non-gate bonus capped at 100 total
  total: number; // /100
  gates: {
    quotedEvidenceBothSides: boolean;
    goldilocksBand: boolean;
    testableWithinOneDay: boolean;
    quantifiedBoundedUpside: boolean;
    subCommunityDisjoint: boolean;
  };
  passedAllGates: boolean;
  killReasons: string[];
}

export interface AdversaryReport {
  verdict: "survives" | "weakened" | "killed";
  killAttemptSummary: string;
  citedPaperIds: string[];
  citationsValidated: boolean;
  trivialityRisk: "low" | "medium" | "high";
  strongestObjection: string;
  whyStillTestable: string;
  modelUsed: string;
}

export interface NoveltySearchRecord {
  query: string;
  source: PaperSource;
  hitCount: number;
  status: "ok" | "rate_limited_429" | "error";
}

export interface ClosestPriorArt {
  paperId: string;
  title: string;
  url: string;
  publishedDate: string;
  whyNotSame: string;
}

export interface NoveltyReport {
  checkedAsOfDate: string;
  statusStatement: string;
  searchesRun: NoveltySearchRecord[];
  coOccurrenceHits: number;
  citationOverlapCheck: {
    aCitesB: boolean;
    bCitesA: boolean;
    sharedThirdPaperCount: number;
  };
  closestPriorArt: ClosestPriorArt[];
  residualRisk: "low" | "medium" | "high";
}

export interface ComboRecord {
  id: string;
  ideaId: string;
  ideaHash: string;
  domain?: AiDomainId;
  paperADomain?: AiDomainId;
  paperBDomain?: AiDomainId;
  isCrossDomain?: boolean;
  crossDomainJumpLabel?: string;
  title: string;
  paperAId: string;
  paperATitle: string;
  paperAUrl?: string;
  paperAPublishedDate?: string;
  paperBId: string;
  paperBTitle: string;
  paperBUrl?: string;
  paperBPublishedDate?: string;
  hypothesis: string;
  whyAuthorsMissedIt: string;
  predictedUpside: string;
  cheapestDecisiveTest: string;
  experimentSkeleton: string;
  killCriteria: string;
  mechanismQuoteA: string;
  mechanismQuoteOffsetA?: QuoteOffset;
  limitationQuoteB: string;
  limitationQuoteOffsetB?: QuoteOffset;
  wholePaperCosine: number;
  mechLimSimilarity: number;
  citationDisjoint: boolean;
  authorDisjoint?: boolean;
  pairScoreBreakdown?: PairScoreBreakdown;
  rubric: RubricBreakdown;
  adversary: AdversaryReport;
  noveltyReport: NoveltyReport;
  status: "shipped" | "killed";
  killReasons: string[];
  modelUsed: string;
  createdAt: string;
}

export interface FunnelStats {
  domain?: AiDomainId;
  queriesExpanded: number;
  papersRetrieved: number;
  papersAfterDedupe: number;
  facetsExtracted: number;
  facetsDropped: number;
  candidatePairsEvaluated: number;
  goldilocksPairs: number;
  crossDomainPairs?: number;
  synthesizedCandidates: number;
  adversaryVetted: number;
  killedCount: number;
  shippedCount: number;
  flashCallsUsed: number;
  liteCallsUsed: number;
  embedCallsUsed: number;
  fromCache: boolean;
  fallbackNotice?: string;
  domainBreakdown?: Record<string, number>;
}

export interface IdeaConstraints {
  datasetConstraint: string;
  computeConstraint: string;
  mustUse: string;
  mustAvoid: string;
}

export interface IdeaRunResult {
  ideaId: string;
  ideaHash: string;
  domain: AiDomainId;
  autoDetectedDomain?: AiDomainId;
  allowCrossDomain?: boolean;
  prompt: string;
  presetKey?: string;
  constraints: IdeaConstraints;
  expandedQueries: string[];
  sourceStatus: SourceStatusSummary;
  funnel: FunnelStats;
  papers: PaperRecord[];
  shippedCombos: ComboRecord[];
  killedCombos: ComboRecord[];
  createdAt: string;
}

export interface ComboFingerprint {
  comboId: string;
  comboTitle: string;
  paperAId: string;
  paperBId: string;
  mechanismTerms: string[];
  limitationTerms: string[];
  hypothesisSummary: string;
}

export interface WatchRecord {
  id: string;
  ideaId: string;
  domain?: AiDomainId;
  label: string;
  queries: string[];
  comboIds: string[];
  fingerprints: ComboFingerprint[];
  active: boolean;
  lastCheckedAt?: string;
  lastResultCount?: number;
  createdAt: string;
}

export type AlertClassification =
  | "strengthens"
  | "kills"
  | "already-done"
  | "irrelevant";

export interface AlertRecord {
  id: string;
  watchId: string;
  domain?: AiDomainId;
  comboId: string;
  comboTitle: string;
  paperId: string;
  paperTitle: string;
  paperUrl: string;
  classification: AlertClassification;
  evidenceQuote: string;
  rationale: string;
  simulated: boolean;
  createdAt: string;
}

export interface LlmCallLogRecord {
  id: string;
  timestamp: string;
  route: string;
  stage: string;
  model: string;
  fallbackUsed: boolean;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: "ok" | "error" | "fallback_ok" | "budget_blocked";
  errorMessage?: string;
}

export interface BudgetCounterRecord {
  id: string;
  datePacific: string;
  flashPrimaryUsed: number;
  flashFallbackUsed: number;
  litePrimaryUsed: number;
  liteFallbackUsed: number;
  embedCallsUsed: number;
  updatedAt: string;
}

export interface BacktestData {
  id: string;
  domain: AiDomainId;
  domainLabel: string;
  isCrossDomainBridge?: boolean;
  status: "pass" | "fail";
  title: string;
  cutoffDate: string;
  heldOutPaper: {
    arxivId: string;
    title: string;
    publishedDate: string;
    url: string;
    abstractExcerpt: string;
  };
  sourcePaperA: {
    arxivId: string;
    domainLabel?: string;
    title: string;
    publishedDate: string;
    url: string;
    mechanismQuote: string;
  };
  sourcePaperB: {
    arxivId: string;
    domainLabel?: string;
    title: string;
    publishedDate: string;
    url: string;
    limitationQuote: string;
  };
  preReleaseRun: {
    corpusSize: number;
    corpusDateRange: string;
    rankedPosition: number;
    wholePaperCosine: number;
    mechLimSimilarity: number;
    rubricScore: number;
    predictedHypothesis: string;
    whyRankedHigh: string;
  };
  postReleaseUnhide: {
    detectedStatus: "already-done";
    matchedArxivId: string;
    matchedDate: string;
    evidenceQuote: string;
    explanation: string;
  };
}
