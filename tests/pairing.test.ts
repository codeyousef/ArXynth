import test from "node:test";
import assert from "node:assert/strict";
import {
  cosineSimilarity,
  isInGoldilocksBand,
  checkCitationDisjointness,
  rankCandidatePairs,
  type PaperVectors,
} from "../lib/pairing";
import type { PaperRecord } from "../lib/types";

function makePaper(id: string, subCommunity: string, references: string[]): PaperRecord {
  return {
    id,
    arxivId: id,
    title: `Paper ${id}`,
    abstract: "Abstract text for 3D generation paper.",
    authors: ["Author A"],
    publishedDate: "2026-01-01",
    source: "arxiv",
    url: `https://arxiv.org/abs/${id}`,
    categories: ["cs.CV"],
    citationCount: 10,
    references,
    facets: {
      problem: "3D generation speed",
      mechanism: "Fast mechanism",
      mechanismQuote: "We introduce a fast mechanism for 3D geometry synthesis.",
      representation: "3DGS",
      dataset: "T3Bench",
      metric: "CLIP",
      statedLimitation: "Slow optimization bottleneck",
      limitationQuote: "Our pipeline remains bottlenecked by slow optimization steps.",
      codeAvailability: "public",
      subCommunity,
    },
    cachedAt: "2027-01-01T00:00:00.000Z",
  };
}

test("cosineSimilarity computes exact geometric dot-product similarity", () => {
  assert.equal(Number(cosineSimilarity([1, 0], [1, 0]).toFixed(4)), 1);
  assert.equal(Number(cosineSimilarity([1, 0], [0, 1]).toFixed(4)), 0);
  assert.equal(Number(cosineSimilarity([1, 1], [1, 0]).toFixed(4)), 0.7071);
});

test("isInGoldilocksBand enforces [0.35, 0.75] inclusive boundaries", () => {
  assert.equal(isInGoldilocksBand(0.34), false);
  assert.equal(isInGoldilocksBand(0.35), true);
  assert.equal(isInGoldilocksBand(0.55), true);
  assert.equal(isInGoldilocksBand(0.75), true);
  assert.equal(isInGoldilocksBand(0.76), false);
});

test("checkCitationDisjointness detects direct citation and shared third-paper overlap", () => {
  const pA = makePaper("2401.0001", "RL Reward", ["2201.0001", "2201.0002"]);
  const pB = makePaper("2401.0002", "Block Diffusion", ["2209.0009"]);
  const pC = makePaper("2401.0003", "Block Diffusion", ["2401.0002", "2201.0001", "2201.0002"]);

  const disjoint = checkCitationDisjointness(pA, pB);
  assert.equal(disjoint.citationDisjoint, true);
  assert.equal(disjoint.aCitesB, false);

  const overlapping = checkCitationDisjointness(pB, pC);
  assert.equal(overlapping.citationDisjoint, false);
  assert.equal(overlapping.bCitesA, true);
});

test("rankCandidatePairs prioritizes Goldilocks citation-disjoint high mechanism-limitation fit over near-duplicate pairs", () => {
  const pA = makePaper("pA", "Reward Pruning", ["r1"]);
  const pB = makePaper("pB", "Chunked 3D Diffusion", ["r2"]);
  const pDup = makePaper("pDup", "Chunked 3D Diffusion", ["pB", "r2"]);

  const vectors = new Map<string, PaperVectors>([
    [
      "pA",
      {
        paperId: "pA",
        wholePaper: [0.8, 0.6, 0, 0], // cosine with pB ([0.55, 0.1, 0.83, 0]) ~ 0.50 (Goldilocks!)
        mechanism: [1, 0, 0, 0],
        limitation: [0, 1, 0, 0],
      },
    ],
    [
      "pB",
      {
        paperId: "pB",
        wholePaper: [0.55, 0.1, 0.83, 0],
        mechanism: [0, 0, 1, 0],
        limitation: [0.98, 0.2, 0, 0], // Strong match with pA.mechanism!
      },
    ],
    [
      "pDup",
      {
        paperId: "pDup",
        wholePaper: [0.56, 0.11, 0.82, 0], // cosine with pB > 0.99 (too close, trivial!)
        mechanism: [0, 0, 1, 0],
        limitation: [0, 0, 0.99, 0.1], // Matches pB.mechanism, NOT pA.mechanism
      },
    ],
  ]);

  const ranked = rankCandidatePairs([pA, pB, pDup], vectors, 5);
  assert.ok(ranked.topPairs.length >= 2);
  assert.equal(ranked.topPairs[0].paperA.id, "pA");
  assert.equal(ranked.topPairs[0].paperB.id, "pB");
  assert.equal(ranked.topPairs[0].inGoldilocksBand, true);
  assert.equal(ranked.topPairs[0].citationDisjoint, true);

  const dupPair = ranked.topPairs.find(
    (p) =>
      (p.paperA.id === "pB" && p.paperB.id === "pDup") ||
      (p.paperA.id === "pDup" && p.paperB.id === "pB")
  );
  assert.ok(dupPair);
  assert.equal(dupPair.inGoldilocksBand, false);
  assert.equal(dupPair.citationDisjoint, false);
  assert.ok(ranked.topPairs[0].compositePairScore > dupPair.compositePairScore);
});
