import type { AdversaryReport, ComboRecord, RubricBreakdown } from "./types";

export const GOLDILOCKS_MIN_COSINE = 0.35;
export const GOLDILOCKS_MAX_COSINE = 0.75;
export const MIN_SHIP_SCORE = 65;
export const MAX_SHIPPED_COMBOS = 3;
export const MAX_CROSS_DOMAIN_BONUS = 4;

export interface RubricEvaluationInput {
  mechanismQuoteA: string;
  limitationQuoteB: string;
  wholePaperCosine: number;
  mechLimSimilarity: number;
  citationDisjoint: boolean;
  subCommunityDisjoint: boolean;
  cheapestDecisiveTest: string;
  predictedUpside: string;
  killCriteria: string;
  datasetMentioned?: string;
  metricMentioned?: string;
  adversary: AdversaryReport;
  coOccurrenceHits: number;
  goldilocksMin?: number;
  goldilocksMax?: number;
  isCrossDomain?: boolean;
}

const QUANTIFIED_PATTERN =
  /(\d+(\.\d+)?\s*(%|x|×|ms|s|sec|min|mins|hr|hrs|hours|fps|hz|db|psnr|ssim|lpips|fid|fvd|fad|wer|ned|clip|clap|utmos|f-score|cd|chamfer|gb|vram|mb|steps|iters|nfe|tok\/s|tokens\/s|rtf|k|m|pts|points))|(reduce|cut|speedup|faster|lower|higher|gain|margin|bound|<=|>=|<|>)/i;

const TIME_WITHIN_ONE_DAY_PATTERN =
  /(\b([1-9]|1[0-9]|2[0-4])\s*(h|hr|hrs|hour|hours)\b|\b(<=|under|within|less than|over|in)\s*(1[\s-]day|24\s*h|24\s*hours|a\s*day)\b|\b1[\s-]day\b|\b[1-9]\d*\s*(min|mins|minutes)\b|\bsingle\s*(a100|h100|l40|t4|v100|rtx\s*\d{4}|gpu|mac|m[1-4])\b|\b1x\s*(a100|h100|l40|t4|v100|rtx\s*\d{4}|gpu|m[1-4])\b|\bapple\s*silicon\b)/i;

const MULTI_DAY_PATTERN =
  /(\b([2-9]|[1-9]\d+)\s*(days|weeks|months)\b|\b(48|72|96|100)\s*(h|hrs|hours)\b|\bmulti-week\b|\b64\s*gpus?\b)/i;

const DATASET_OR_BENCHMARK_PATTERN =
  /(objaverse|gso|google scanned objects|t3bench|gp?t?eval3d|shapenet|scannet|mip-nerf|dtu|abo|omniobject3d|mvimgnet|thuman|co3d|ruler|needle-in-a-haystack|longbench|gsm8k|math-500|math|mmlu|wikitext|sharegpt|swe-bench|gaia|toolbench|webarena|osworld|alfworld|vbench|ucf-101|msr-vtt|webvid|evalcrafter|musiccaps|audiocaps|songdescriber|jamendo|geneval|dpg-bench|anytext|mario-eval|t2i-compbench|librispeech|seed-tts|vctk|expresso|imagenet|cifar|mmmu|mathvista|pope|video-mme|docvqa|libero|calvin|rlbench|simplerenv|meta-world|mt-bench|rewardbench|livecodebench|ifeval|prompt|benchmark|dataset|eval(?:uation)?\s*(?:set|pairs|suite))/i;

const METRIC_PATTERN =
  /(clip|clap|fid|fvd|fad|psnr|ssim|lpips|chamfer|f-score|iou|wer|cer|ned|ocr|utmos|mos|secs|sim-o|speaker similarity|pesq|stoi|perplexity|ppl|accuracy|pass@1|f1|bleu|rouge|success rate|win rate|ttft|first-packet|tokens\/s|tok\/s|throughput|rtf|wall-clock|runtime|latency|seconds|minutes|vram|memory|gpu-hours|kid|user study|edge|manifold|normal|albedo|roughness|relighting|sds|vbench|geneval|hz|ece)/i;

const BASELINE_PATTERN =
  /(baseline|vs\.?|versus|compared to|relative to|against|ablation|original|vanilla|upstream|control|paper b|unmodified|standard|replace|replacing|swap|swapping|uncompressed|full-precision|without)/i;

export function hasSubstantiveQuote(quote: string | undefined): boolean {
  if (!quote) return false;
  const cleaned = quote.trim();
  return cleaned.length >= 24 && cleaned.split(/\s+/).length >= 5;
}

export function isTestableWithinOneDay(
  cheapestDecisiveTest: string,
  killCriteria: string,
  datasetMentioned?: string,
  metricMentioned?: string
): boolean {
  const combined = `${cheapestDecisiveTest} ${killCriteria} ${datasetMentioned ?? ""} ${metricMentioned ?? ""}`;
  if (MULTI_DAY_PATTERN.test(combined)) return false;

  const hasDataset =
    Boolean(datasetMentioned && datasetMentioned.trim().length >= 3) ||
    DATASET_OR_BENCHMARK_PATTERN.test(combined);
  const hasMetric =
    Boolean(metricMentioned && metricMentioned.trim().length >= 2) ||
    METRIC_PATTERN.test(combined);
  const hasBaseline = BASELINE_PATTERN.test(combined);
  const hasFastTimeframe = TIME_WITHIN_ONE_DAY_PATTERN.test(combined);

  return hasDataset && hasMetric && hasBaseline && hasFastTimeframe;
}

export function hasQuantifiedBoundedUpside(predictedUpside: string, killCriteria: string): boolean {
  const text = `${predictedUpside} ${killCriteria}`.trim();
  if (text.length < 15) return false;
  const hasNumber = /\d+(\.\d+)?/.test(text);
  const hasUnitOrBound = QUANTIFIED_PATTERN.test(text);
  return hasNumber && hasUnitOrBound;
}

export function evaluateRubricAndGates(input: RubricEvaluationInput): RubricBreakdown {
  const killReasons: string[] = [];
  const minBand = input.goldilocksMin ?? GOLDILOCKS_MIN_COSINE;
  const maxBand = input.goldilocksMax ?? GOLDILOCKS_MAX_COSINE;
  const midpoint = (minBand + maxBand) / 2;
  const halfWidth = Math.max(0.05, (maxBand - minBand) / 2);

  // Hard Gate 1: Quoted evidence on both sides (mechanism A + limitation B)
  const quotedEvidenceBothSides =
    hasSubstantiveQuote(input.mechanismQuoteA) && hasSubstantiveQuote(input.limitationQuoteB);
  if (!quotedEvidenceBothSides) {
    killReasons.push("Missing verbatim limitation-mechanism evidence quotes on both sides.");
  }

  // Hard Gate 2: Domain-tunable Goldilocks whole-paper cosine band (default [0.35, 0.75])
  const goldilocksBand =
    input.wholePaperCosine >= minBand && input.wholePaperCosine <= maxBand;
  if (!goldilocksBand) {
    if (input.wholePaperCosine > maxBand) {
      killReasons.push(
        `Triviality kill: whole-paper cosine ${input.wholePaperCosine.toFixed(2)} exceeds Goldilocks ceiling (${maxBand.toFixed(2)}) — papers already occupy near-identical subspace.`
      );
    } else {
      killReasons.push(
        `Distance kill: whole-paper cosine ${input.wholePaperCosine.toFixed(2)} falls below Goldilocks floor (${minBand.toFixed(2)}) — insufficient structural bridge.`
      );
    }
  }

  // Hard Gate 3: Testability (dataset + metric + baseline + <= 1 day)
  const testableWithinOneDay = isTestableWithinOneDay(
    input.cheapestDecisiveTest,
    input.killCriteria,
    input.datasetMentioned,
    input.metricMentioned
  );
  if (!testableWithinOneDay) {
    killReasons.push(
      "Untestable kill: decisive test lacks explicit dataset, metric, baseline comparison, or exceeds <= 1 day compute bound."
    );
  }

  // Hard Gate 4: Quantified and bounded upside
  const quantifiedBoundedUpside = hasQuantifiedBoundedUpside(
    input.predictedUpside,
    input.killCriteria
  );
  if (!quantifiedBoundedUpside) {
    killReasons.push("Unbounded upside kill: predicted upside and kill criteria lack numeric bounds.");
  }

  // Hard Gate 5: Non-obviousness / sub-community disjointness
  const subCommunityDisjoint = input.subCommunityDisjoint || input.citationDisjoint;
  if (!subCommunityDisjoint) {
    killReasons.push(
      "Obviousness kill: papers share the same sub-community and direct citation neighborhood."
    );
  }

  // Adversary kill check
  if (input.adversary.verdict === "killed") {
    killReasons.push(`Adversary kill: ${input.adversary.strongestObjection}`);
  }
  if (!input.adversary.citationsValidated) {
    killReasons.push("Citation integrity kill: adversary referenced unverified paper IDs.");
  }

  // Weighted Rubric / 100 (External signals + deterministic components)
  // 1. Fit (max 25)
  const normalizedFit = Math.max(0, Math.min(1, (input.mechLimSimilarity - 0.35) / 0.55));
  const fit = Math.round(normalizedFit * 20) + (quotedEvidenceBothSides ? 5 : 0);

  // 2. Testability (max 20)
  const testability = testableWithinOneDay
    ? 17 + (/\d/.test(input.killCriteria) ? 3 : 0)
    : Math.min(
        9,
        (DATASET_OR_BENCHMARK_PATTERN.test(input.cheapestDecisiveTest) ? 4 : 0) +
          (METRIC_PATTERN.test(input.cheapestDecisiveTest) ? 4 : 0)
      );

  // 3. Novelty survival (max 20)
  let noveltySurvival = 0;
  if (input.adversary.verdict === "survives") noveltySurvival = 18;
  else if (input.adversary.verdict === "weakened") noveltySurvival = 13;
  else noveltySurvival = 4;
  if (input.coOccurrenceHits === 0) noveltySurvival += 2;
  else if (input.coOccurrenceHits >= 3) noveltySurvival = Math.max(0, noveltySurvival - 6);
  else if (input.coOccurrenceHits >= 1) noveltySurvival = Math.max(0, noveltySurvival - 2);
  if (input.adversary.trivialityRisk === "high") noveltySurvival = Math.max(0, noveltySurvival - 5);
  else if (input.adversary.trivialityRisk === "medium")
    noveltySurvival = Math.max(0, noveltySurvival - 2);
  noveltySurvival = Math.max(0, Math.min(20, noveltySurvival));

  // 4. Goldilocks band score (max 15): peaks at domain midpoint
  let goldilocks = 0;
  if (goldilocksBand) {
    const distFromCenter = Math.abs(input.wholePaperCosine - midpoint) / halfWidth;
    goldilocks = Math.round(15 - distFromCenter * 5);
  } else {
    goldilocks = 3;
  }

  // 5. Disjointness (max 10)
  const disjointness = (input.citationDisjoint ? 6 : 0) + (input.subCommunityDisjoint ? 4 : 0);

  // 6. Upside boundedness (max 10)
  const upside = quantifiedBoundedUpside
    ? /\d+(\.\d+)?\s*%|\d+(\.\d+)?x/i.test(input.predictedUpside)
      ? 9
      : 7
    : 3;

  // 7. Cross-domain bonus (rubric bonus ONLY — explicitly never a hard gate)
  const crossDomainBonus = input.isCrossDomain ? MAX_CROSS_DOMAIN_BONUS : 0;

  const total = Math.max(
    0,
    Math.min(
      100,
      fit + testability + noveltySurvival + goldilocks + disjointness + upside + crossDomainBonus
    )
  );

  const passedAllGates =
    quotedEvidenceBothSides &&
    goldilocksBand &&
    testableWithinOneDay &&
    quantifiedBoundedUpside &&
    subCommunityDisjoint &&
    input.adversary.verdict !== "killed" &&
    input.adversary.citationsValidated;

  if (passedAllGates && total <= MIN_SHIP_SCORE) {
    killReasons.push(`Score below threshold: ${total}/100 <= ${MIN_SHIP_SCORE}/100 shipping bar.`);
  }

  return {
    fit,
    testability,
    noveltySurvival,
    goldilocks,
    disjointness,
    upside,
    crossDomainBonus,
    total,
    gates: {
      quotedEvidenceBothSides,
      goldilocksBand,
      testableWithinOneDay,
      quantifiedBoundedUpside,
      subCommunityDisjoint,
    },
    passedAllGates,
    killReasons,
  };
}

export function selectShippedAndKilled(combos: ComboRecord[]): {
  shipped: ComboRecord[];
  killed: ComboRecord[];
} {
  const ranked = [...combos].sort((a, b) => b.rubric.total - a.rubric.total);
  const shipped: ComboRecord[] = [];
  const killed: ComboRecord[] = [];

  for (const combo of ranked) {
    const eligible =
      combo.rubric.passedAllGates &&
      combo.rubric.total > MIN_SHIP_SCORE &&
      shipped.length < MAX_SHIPPED_COMBOS;

    if (eligible) {
      shipped.push({ ...combo, status: "shipped", killReasons: [] });
    } else {
      const reasons =
        combo.rubric.killReasons.length > 0
          ? combo.rubric.killReasons
          : shipped.length >= MAX_SHIPPED_COMBOS
            ? [`Capped at top ${MAX_SHIPPED_COMBOS} shipped leads (ranked below cutoff).`]
            : [`Rubric score ${combo.rubric.total}/100 did not clear ${MIN_SHIP_SCORE}/100.`];
      killed.push({ ...combo, status: "killed", killReasons: reasons });
    }
  }

  return { shipped, killed };
}
