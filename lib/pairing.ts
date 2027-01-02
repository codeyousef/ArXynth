import { inferPaperDomain, type AiDomainId } from "./domains";
import { GOLDILOCKS_MAX_COSINE, GOLDILOCKS_MIN_COSINE } from "./rubric";
import type { CandidatePair, PairScoreBreakdown, PaperRecord, QuoteOffset } from "./types";

export interface PaperVectors {
  paperId: string;
  wholePaper: number[];
  mechanism: number[];
  limitation: number[];
}

export interface RankPairOptions {
  maxPairs?: number;
  goldilocksMin?: number;
  goldilocksMax?: number;
  allowCrossDomain?: boolean;
  targetDomain?: AiDomainId;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export function isInGoldilocksBand(
  cosine: number,
  min = GOLDILOCKS_MIN_COSINE,
  max = GOLDILOCKS_MAX_COSINE
): boolean {
  return cosine >= min && cosine <= max;
}

/**
 * Computes character offsets for an extracted quote inside a paper abstract.
 * Falls back to matching the longest 4-word anchor span when minor punctuation differs.
 */
export function findQuoteOffset(abstract: string, quote: string): QuoteOffset | undefined {
  const hay = abstract || "";
  const needle = (quote || "").trim().replace(/^["']+|["']+$/g, "");
  if (!hay || needle.length < 12) return undefined;

  const lowerHay = hay.toLowerCase();
  const lowerNeedle = needle.toLowerCase();

  const directIdx = lowerHay.indexOf(lowerNeedle);
  if (directIdx !== -1) {
    return {
      start: directIdx,
      end: directIdx + needle.length,
      exactMatch: true,
    };
  }

  // Try matching first 5-word or 4-word anchor window to locate near-verbatim excerpt
  const words = lowerNeedle.split(/\s+/).filter((w) => w.length >= 2);
  for (const winSize of [5, 4, 3]) {
    if (words.length < winSize) continue;
    for (let startWord = 0; startWord <= Math.min(4, words.length - winSize); startWord++) {
      const anchor = words.slice(startWord, startWord + winSize).join(" ");
      const idx = lowerHay.indexOf(anchor);
      if (idx !== -1) {
        return {
          start: idx,
          end: Math.min(hay.length, idx + needle.length),
          exactMatch: false,
        };
      }
    }
  }

  return undefined;
}

export function checkCitationDisjointness(
  paperA: PaperRecord,
  paperB: PaperRecord
): {
  aCitesB: boolean;
  bCitesA: boolean;
  sharedThirdPaperCount: number;
  citationDisjoint: boolean;
} {
  const refsA = new Set((paperA.references ?? []).map((r) => r.toLowerCase()));
  const refsB = new Set((paperB.references ?? []).map((r) => r.toLowerCase()));

  const idA = (paperA.arxivId || paperA.id).toLowerCase();
  const idB = (paperB.arxivId || paperB.id).toLowerCase();

  const aCitesB = refsA.has(idB) || refsA.has(paperB.id.toLowerCase());
  const bCitesA = refsB.has(idA) || refsB.has(paperA.id.toLowerCase());

  let sharedThirdPaperCount = 0;
  for (const ref of refsA) {
    if (refsB.has(ref)) sharedThirdPaperCount++;
  }

  return {
    aCitesB,
    bCitesA,
    sharedThirdPaperCount,
    citationDisjoint: !aCitesB && !bCitesA && sharedThirdPaperCount <= 1,
  };
}

function normalizeAuthorKey(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1];
  const firstInitial = parts[0][0];
  return `${firstInitial}_${last}`;
}

export function checkAuthorDisjointness(
  paperA: PaperRecord,
  paperB: PaperRecord
): {
  authorDisjoint: boolean;
  sharedAuthors: string[];
} {
  const keysA = new Set(
    (paperA.authors ?? []).map(normalizeAuthorKey).filter((k) => k.length >= 3)
  );
  if (keysA.size === 0 || (paperB.authors ?? []).length === 0) {
    return { authorDisjoint: true, sharedAuthors: [] };
  }

  const sharedAuthors: string[] = [];
  for (const rawB of paperB.authors ?? []) {
    const keyB = normalizeAuthorKey(rawB);
    if (keyB && keysA.has(keyB)) {
      sharedAuthors.push(rawB);
    }
  }

  return {
    authorDisjoint: sharedAuthors.length === 0,
    sharedAuthors,
  };
}

export function checkSubCommunityDisjoint(paperA: PaperRecord, paperB: PaperRecord): boolean {
  const subA = (paperA.facets?.subCommunity ?? "").trim().toLowerCase();
  const subB = (paperB.facets?.subCommunity ?? "").trim().toLowerCase();
  if (subA && subB) {
    return subA !== subB;
  }
  const repA = (paperA.facets?.representation ?? "").trim().toLowerCase();
  const repB = (paperB.facets?.representation ?? "").trim().toLowerCase();
  if (repA && repB) {
    return repA !== repB;
  }
  return true;
}

/**
 * Deterministic fallback lexical vector when embedding API is unavailable in unit tests
 * or degraded mode. Live runs always embed with gemini-embedding-001 / gemini-embedding-2.
 */
export function buildDeterministicBagVector(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);

  for (const tok of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      hash ^= tok.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dims;
    vec[idx] += 1;
  }
  return vec;
}

export function rankCandidatePairs(
  papers: PaperRecord[],
  vectorsByPaperId: Map<string, PaperVectors>,
  optionsOrMaxPairs: number | RankPairOptions = 8
): {
  allEvaluatedCount: number;
  goldilocksCount: number;
  crossDomainCount: number;
  topPairs: CandidatePair[];
} {
  const opts: RankPairOptions =
    typeof optionsOrMaxPairs === "number"
      ? { maxPairs: optionsOrMaxPairs }
      : optionsOrMaxPairs;

  const maxPairs = opts.maxPairs ?? 8;
  const minBand = opts.goldilocksMin ?? GOLDILOCKS_MIN_COSINE;
  const maxBand = opts.goldilocksMax ?? GOLDILOCKS_MAX_COSINE;
  const allowCrossDomain = opts.allowCrossDomain ?? true;
  const midpoint = (minBand + maxBand) / 2;
  const halfWidth = Math.max(0.05, (maxBand - minBand) / 2);

  const withFacets = papers.filter((p) => Boolean(p.facets));
  const domainByPaperId = new Map<string, AiDomainId>();
  for (const p of withFacets) {
    const inferred =
      p.facets?.inferredDomain ||
      p.domain ||
      inferPaperDomain({
        title: p.title,
        abstract: p.abstract,
        categories: p.categories,
      });
    domainByPaperId.set(p.id, inferred);
  }

  const candidates: CandidatePair[] = [];
  let allEvaluatedCount = 0;
  let goldilocksCount = 0;
  let crossDomainCount = 0;

  for (let i = 0; i < withFacets.length; i++) {
    for (let j = 0; j < withFacets.length; j++) {
      if (i === j) continue;
      const paperA = withFacets[i];
      const paperB = withFacets[j];
      const vecA = vectorsByPaperId.get(paperA.id);
      const vecB = vectorsByPaperId.get(paperB.id);
      if (!vecA || !vecB) continue;

      const paperADomain = domainByPaperId.get(paperA.id) || "genai";
      const paperBDomain = domainByPaperId.get(paperB.id) || "genai";
      const isCrossDomain = paperADomain !== paperBDomain;
      if (isCrossDomain && !allowCrossDomain) continue;

      allEvaluatedCount++;

      const wholePaperCosine = Number(
        cosineSimilarity(vecA.wholePaper, vecB.wholePaper).toFixed(4)
      );
      const mechLimSimilarity = Number(
        cosineSimilarity(vecA.mechanism, vecB.limitation).toFixed(4)
      );
      const inGoldilocksBand = isInGoldilocksBand(wholePaperCosine, minBand, maxBand);
      if (inGoldilocksBand) goldilocksCount++;
      if (isCrossDomain && inGoldilocksBand) crossDomainCount++;

      const citation = checkCitationDisjointness(paperA, paperB);
      const authors = checkAuthorDisjointness(paperA, paperB);
      const subCommunityDisjoint =
        isCrossDomain || checkSubCommunityDisjoint(paperA, paperB);

      const mechLimComponent = Number((mechLimSimilarity * 0.6).toFixed(4));
      const goldilocksComponent = Number(
        (inGoldilocksBand
          ? 0.24 * (1 - Math.abs(wholePaperCosine - midpoint) / (halfWidth * 1.25))
          : -0.35
        ).toFixed(4)
      );
      const citationDisjointComponent = Number((citation.citationDisjoint ? 0.12 : -0.1).toFixed(4));
      const authorDisjointComponent = Number((authors.authorDisjoint ? 0.06 : -0.08).toFixed(4));
      const subCommunityComponent = Number((subCommunityDisjoint ? 0.06 : 0).toFixed(4));
      // Cross-domain jump gets a non-gate bonus when Paper A transfers into the user's target domain (or any domain if unspecified)
      const alignsWithTarget = !opts.targetDomain || paperBDomain === opts.targetDomain;
      const crossDomainBonus = Number(
        (isCrossDomain && allowCrossDomain && alignsWithTarget ? 0.07 : 0).toFixed(4)
      );

      const totalPairScore = Number(
        (
          mechLimComponent +
          goldilocksComponent +
          citationDisjointComponent +
          authorDisjointComponent +
          subCommunityComponent +
          crossDomainBonus
        ).toFixed(4)
      );

      const scoreBreakdown: PairScoreBreakdown = {
        mechLimComponent,
        goldilocksComponent,
        citationDisjointComponent,
        authorDisjointComponent,
        subCommunityComponent,
        crossDomainBonus,
        totalPairScore,
      };

      candidates.push({
        pairId: `${paperA.id}__x__${paperB.id}`,
        paperA,
        paperB,
        paperADomain,
        paperBDomain,
        isCrossDomain,
        wholePaperCosine,
        mechLimSimilarity,
        inGoldilocksBand,
        goldilocksBandUsed: [minBand, maxBand],
        citationDisjoint: citation.citationDisjoint,
        authorDisjoint: authors.authorDisjoint,
        sharedCitationOverlap: citation.sharedThirdPaperCount,
        subCommunityDisjoint,
        compositePairScore: totalPairScore,
        scoreBreakdown,
      });
    }
  }

  candidates.sort((a, b) => b.compositePairScore - a.compositePairScore);

  const seenUndirected = new Set<string>();
  const usedPapers = new Set<string>();
  const topPairs: CandidatePair[] = [];

  // Pass 1: diversify top pairs so one noisy paper cannot monopolize all 3 synthesis slots
  for (const pair of candidates) {
    if (!pair.inGoldilocksBand) continue;
    const key = [pair.paperA.id, pair.paperB.id].sort().join("::");
    if (seenUndirected.has(key)) continue;
    if (usedPapers.has(pair.paperA.id) || usedPapers.has(pair.paperB.id)) continue;
    seenUndirected.add(key);
    usedPapers.add(pair.paperA.id);
    usedPapers.add(pair.paperB.id);
    topPairs.push(pair);
    if (topPairs.length >= maxPairs) break;
  }

  // Pass 2: if corpus is small, fill remaining slots allowing paper reuse (still undirected-unique)
  if (topPairs.length < maxPairs) {
    for (const pair of candidates) {
      if (!pair.inGoldilocksBand && topPairs.length >= maxPairs) continue;
      const key = [pair.paperA.id, pair.paperB.id].sort().join("::");
      if (seenUndirected.has(key)) continue;
      seenUndirected.add(key);
      topPairs.push(pair);
      if (topPairs.length >= maxPairs) break;
    }
  }

  return {
    allEvaluatedCount,
    goldilocksCount,
    crossDomainCount,
    topPairs,
  };
}
