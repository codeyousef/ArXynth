import { GOLDILOCKS_MAX_COSINE, GOLDILOCKS_MIN_COSINE } from "./rubric";
import type { CandidatePair, PaperRecord } from "./types";

export interface PaperVectors {
  paperId: string;
  wholePaper: number[];
  mechanism: number[];
  limitation: number[];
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

export function isInGoldilocksBand(cosine: number): boolean {
  return cosine >= GOLDILOCKS_MIN_COSINE && cosine <= GOLDILOCKS_MAX_COSINE;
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
 * or degraded mode. Live runs always embed with gemini-embedding-2 / gemini-embedding-001.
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
  maxPairs = 8
): {
  allEvaluatedCount: number;
  goldilocksCount: number;
  topPairs: CandidatePair[];
} {
  const withFacets = papers.filter((p) => Boolean(p.facets));
  const candidates: CandidatePair[] = [];
  let allEvaluatedCount = 0;
  let goldilocksCount = 0;

  for (let i = 0; i < withFacets.length; i++) {
    for (let j = 0; j < withFacets.length; j++) {
      if (i === j) continue;
      const paperA = withFacets[i];
      const paperB = withFacets[j];
      const vecA = vectorsByPaperId.get(paperA.id);
      const vecB = vectorsByPaperId.get(paperB.id);
      if (!vecA || !vecB) continue;

      allEvaluatedCount++;

      const wholePaperCosine = Number(
        cosineSimilarity(vecA.wholePaper, vecB.wholePaper).toFixed(4)
      );
      const mechLimSimilarity = Number(
        cosineSimilarity(vecA.mechanism, vecB.limitation).toFixed(4)
      );
      const inGoldilocksBand = isInGoldilocksBand(wholePaperCosine);
      if (inGoldilocksBand) goldilocksCount++;

      const citation = checkCitationDisjointness(paperA, paperB);
      const subCommunityDisjoint = checkSubCommunityDisjoint(paperA, paperB);

      // Goldilocks band preference + mechanism(A)->limitation(B) alignment + citation disjoint bonus
      const goldilocksBonus = inGoldilocksBand
        ? 0.25 * (1 - Math.abs(wholePaperCosine - 0.55) / 0.25)
        : -0.35;
      const disjointBonus =
        (citation.citationDisjoint ? 0.14 : -0.1) + (subCommunityDisjoint ? 0.08 : 0);

      const compositePairScore = Number(
        (mechLimSimilarity * 0.65 + goldilocksBonus + disjointBonus).toFixed(4)
      );

      candidates.push({
        pairId: `${paperA.id}__x__${paperB.id}`,
        paperA,
        paperB,
        wholePaperCosine,
        mechLimSimilarity,
        inGoldilocksBand,
        citationDisjoint: citation.citationDisjoint,
        sharedCitationOverlap: citation.sharedThirdPaperCount,
        subCommunityDisjoint,
        compositePairScore,
      });
    }
  }

  candidates.sort((a, b) => b.compositePairScore - a.compositePairScore);

  // Avoid reciprocal duplicates (A->B and B->A) in top list; prefer Goldilocks band first
  const seenUndirected = new Set<string>();
  const topPairs: CandidatePair[] = [];

  for (const pair of candidates) {
    if (!pair.inGoldilocksBand && topPairs.length >= maxPairs) continue;
    const key = [pair.paperA.id, pair.paperB.id].sort().join("::");
    if (seenUndirected.has(key)) continue;
    seenUndirected.add(key);
    topPairs.push(pair);
    if (topPairs.length >= maxPairs) break;
  }

  return {
    allEvaluatedCount,
    goldilocksCount,
    topPairs,
  };
}
