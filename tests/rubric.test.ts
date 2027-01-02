import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateRubricAndGates,
  selectShippedAndKilled,
  MIN_SHIP_SCORE,
  MAX_SHIPPED_COMBOS,
} from "../lib/rubric";
import type { AdversaryReport, ComboRecord } from "../lib/types";

const survivingAdversary: AdversaryReport = {
  verdict: "survives",
  killAttemptSummary: "Checked retrieved SDS and RL-guided 3D papers; no identical blockwise reward transfer found.",
  citedPaperIds: ["arxiv_2404_07191", "arxiv_2308_04079"],
  citationsValidated: true,
  trivialityRisk: "low",
  strongestObjection: "Reward latency could add 8-12% overhead per denoising iteration.",
  whyStillTestable: "Can benchmark wall-clock and CLIP score on 50 T3Bench prompts in 6 hours on 1x A100.",
  modelUsed: "gemini-3.8-flash",
};

test("Rubric ships high-scoring candidate passing all 5 hard gates (Block3D x OuroReward archetype)", () => {
  const result = evaluateRubricAndGates({
    mechanismQuoteA:
      "OuroReward trains a lightweight latent step-level reward head that prunes low-fidelity diffusion trajectories after 20% of steps.",
    limitationQuoteB:
      "Block3D generates chunked 3D tokens faster than global attention, yet wasted compute on degenerate early geometry blocks slows inference by 3x.",
    wholePaperCosine: 0.54,
    mechLimSimilarity: 0.86,
    citationDisjoint: true,
    subCommunityDisjoint: true,
    cheapestDecisiveTest:
      "Run 100 T3Bench prompts on 1x A100 for 6 hours comparing baseline Block3D vs OuroReward-pruned Block3D on CLIP score and wall-clock seconds.",
    predictedUpside: "Reduce per-asset text-to-3D latency by 30-45% while holding CLIP score within 1.5% of baseline.",
    killCriteria: "Kill if latency reduction is < 15% or T3Bench CLIP drops > 2.5% vs baseline Block3D.",
    datasetMentioned: "T3Bench",
    metricMentioned: "CLIP score and wall-clock seconds",
    adversary: survivingAdversary,
    coOccurrenceHits: 0,
  });

  assert.equal(result.passedAllGates, true);
  assert.ok(result.total > MIN_SHIP_SCORE, `Expected score > ${MIN_SHIP_SCORE}, got ${result.total}`);
  assert.equal(result.killReasons.length, 0);
});

test("Hard gate kills trivial high-cosine pair (PixSDS + E-SDS archetype)", () => {
  const result = evaluateRubricAndGates({
    mechanismQuoteA: "E-SDS replaces vanilla score distillation weighting with annealed timestep schedules.",
    limitationQuoteB: "PixSDS still exhibits minor color saturation artifacts at high classifier-free guidance.",
    wholePaperCosine: 0.88, // Outside Goldilocks ceiling 0.75
    mechLimSimilarity: 0.79,
    citationDisjoint: false,
    subCommunityDisjoint: false,
    cheapestDecisiveTest:
      "Evaluate 40 T3Bench prompts in 4 hours on 1x A100 measuring CLIP score vs baseline PixSDS.",
    predictedUpside: "Improve CLIP score by 1-2% with identical runtime.",
    killCriteria: "Kill if CLIP gain < 1.0% vs baseline.",
    adversary: { ...survivingAdversary, trivialityRisk: "high", verdict: "weakened" },
    coOccurrenceHits: 3,
  });

  assert.equal(result.passedAllGates, false);
  assert.equal(result.gates.goldilocksBand, false);
  assert.equal(result.gates.subCommunityDisjoint, false);
  assert.ok(result.killReasons.some((r) => r.toLowerCase().includes("triviality")));
});

test("Hard gate kills untestable multi-week pair (HoloWorld + ArtStage archetype)", () => {
  const result = evaluateRubricAndGates({
    mechanismQuoteA: "ArtStage learns scene-level articulated layout priors over massive curated indoor datasets.",
    limitationQuoteB: "HoloWorld struggles to preserve long-horizon multi-room physical coherence during traversal.",
    wholePaperCosine: 0.51,
    mechLimSimilarity: 0.76,
    citationDisjoint: true,
    subCommunityDisjoint: true,
    cheapestDecisiveTest:
      "Retrain a full multi-room foundation world model from scratch over 3 weeks on 64 GPUs and inspect visual quality.",
    predictedUpside: "Potentially better holistic scene layout feel.",
    killCriteria: "Subjective user impression looks worse.",
    adversary: survivingAdversary,
    coOccurrenceHits: 0,
  });

  assert.equal(result.passedAllGates, false);
  assert.equal(result.gates.testableWithinOneDay, false);
  assert.equal(result.gates.quantifiedBoundedUpside, false);
  assert.ok(result.killReasons.some((r) => r.toLowerCase().includes("untestable")));
});

test("Hard gate kills combo when verbatim quotes are missing on either side", () => {
  const result = evaluateRubricAndGates({
    mechanismQuoteA: "Fast",
    limitationQuoteB: "Slow rendering in complex 3D scenes across multiple views.",
    wholePaperCosine: 0.55,
    mechLimSimilarity: 0.81,
    citationDisjoint: true,
    subCommunityDisjoint: true,
    cheapestDecisiveTest: "Compare baseline on Objaverse in 8 hours on 1x A100 using Chamfer distance.",
    predictedUpside: "Cut Chamfer distance by 15%.",
    killCriteria: "Kill if Chamfer improves < 5% vs baseline.",
    adversary: survivingAdversary,
    coOccurrenceHits: 0,
  });

  assert.equal(result.passedAllGates, false);
  assert.equal(result.gates.quotedEvidenceBothSides, false);
});

test("selectShippedAndKilled caps shipped combos at max 3 and ranks descending", () => {
  const makeCombo = (id: string, score: number, passed: boolean): ComboRecord => ({
    id,
    ideaId: "idea_1",
    ideaHash: "hash1234",
    title: `Combo ${id}`,
    paperAId: "a",
    paperATitle: "Paper A",
    paperBId: "b",
    paperBTitle: "Paper B",
    hypothesis: "Hypothesis text",
    whyAuthorsMissedIt: "Reason text",
    predictedUpside: "30% faster",
    cheapestDecisiveTest: "4 hours on Objaverse",
    experimentSkeleton: "Step 1",
    killCriteria: "< 10% gain",
    mechanismQuoteA: "Quoted mechanism from paper A with sufficient length.",
    limitationQuoteB: "Quoted limitation from paper B with sufficient length.",
    wholePaperCosine: 0.52,
    mechLimSimilarity: 0.82,
    citationDisjoint: true,
    rubric: {
      fit: 22,
      testability: 19,
      noveltySurvival: 18,
      goldilocks: 14,
      disjointness: 10,
      upside: 9,
      total: score,
      gates: {
        quotedEvidenceBothSides: true,
        goldilocksBand: true,
        testableWithinOneDay: true,
        quantifiedBoundedUpside: true,
        subCommunityDisjoint: true,
      },
      passedAllGates: passed,
      killReasons: passed ? [] : ["Gate failed"],
    },
    adversary: survivingAdversary,
    noveltyReport: {
      checkedAsOfDate: "2027-01-01",
      statusStatement: "No prior art found in searched sources as of 2027-01-01.",
      searchesRun: [],
      coOccurrenceHits: 0,
      citationOverlapCheck: { aCitesB: false, bCitesA: false, sharedThirdPaperCount: 0 },
      closestPriorArt: [],
      residualRisk: "low",
    },
    status: "shipped",
    killReasons: [],
    modelUsed: "gemini-3.8-flash",
    createdAt: "2027-01-01T00:00:00.000Z",
  });

  const combos = [
    makeCombo("c1", 86, true),
    makeCombo("c2", 79, true),
    makeCombo("c3", 74, true),
    makeCombo("c4", 71, true), // Should be capped out (4th above 65)
    makeCombo("c5", 62, true), // Below 65 threshold
    makeCombo("c6", 81, false), // Failed hard gate
  ];

  const { shipped, killed } = selectShippedAndKilled(combos);
  assert.equal(shipped.length, MAX_SHIPPED_COMBOS);
  assert.deepEqual(
    shipped.map((c) => c.id),
    ["c1", "c2", "c3"]
  );
  assert.equal(killed.length, 3);
  assert.ok(killed.every((c) => c.status === "killed" && c.killReasons.length > 0));
});

test("Regression: concrete 1x RTX 4090 replacement test on VCTK with SECS + latency passes testability gate", () => {
  const result = evaluateRubricAndGates({
    mechanismQuoteA:
      "CosyVoice 2 introduces finite scalar quantization speech tokens enabling streaming zero-shot voice synthesis with 150ms first-packet latency.",
    limitationQuoteB:
      "Current expressive audio backbones degrade in speaker similarity and exceed 500ms latency under 4-bit edge quantization.",
    wholePaperCosine: 0.62,
    mechLimSimilarity: 0.74,
    citationDisjoint: true,
    subCommunityDisjoint: true,
    cheapestDecisiveTest:
      "Replace the audio backbone speaker conditioning module with extracted CosyVoice 2 speaker embeddings on 100 VCTK evaluation pairs using 4-bit quantized weights on 1x RTX 4090.",
    predictedUpside: "Cut first-packet latency by 40% while maintaining SECS above 0.75.",
    killCriteria:
      "If SECS drops below 0.70 or first-packet latency exceeds 500ms under 4-bit quantization on 1x RTX 4090, reject.",
    datasetMentioned: "VCTK",
    metricMentioned: "SECS and first-packet latency",
    adversary: { ...survivingAdversary, verdict: "weakened", trivialityRisk: "medium" },
    coOccurrenceHits: 0,
  });

  assert.equal(result.gates.testableWithinOneDay, true);
  assert.equal(result.passedAllGates, true);
  assert.ok(result.total > MIN_SHIP_SCORE, `Expected score > ${MIN_SHIP_SCORE}, got ${result.total}`);
});

