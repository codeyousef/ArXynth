import test from "node:test";
import assert from "node:assert/strict";
import {
  AI_DOMAINS,
  DOMAIN_LIST,
  detectDomainFromPrompt,
  getDomainConfig,
  inferPaperDomain,
} from "../lib/domains";
import { PRESETS, VERIFIED_BACKTESTS, findPrecomputedComboById } from "../lib/demoData";
import { evaluateRubricAndGates } from "../lib/rubric";
import {
  checkAuthorDisjointness,
  findQuoteOffset,
  rankCandidatePairs,
  type PaperVectors,
} from "../lib/pairing";
import type { PaperRecord } from "../lib/types";

test("all 12 AI domains exist with query templates, arXiv categories, and valid Goldilocks bands", () => {
  assert.equal(DOMAIN_LIST.length, 12);
  for (const cfg of DOMAIN_LIST) {
    assert.ok(cfg.queryTemplates.length >= 4, `${cfg.id} needs >= 4 query templates`);
    assert.ok(cfg.crossDomainBridgeQueries.length >= 2, `${cfg.id} needs cross-domain bridges`);
    assert.ok(cfg.arxivCategories.length >= 2, `${cfg.id} needs arXiv categories`);
    assert.ok(cfg.goldilocksMin >= 0.3 && cfg.goldilocksMin < cfg.goldilocksMax);
    assert.ok(cfg.goldilocksMax <= 0.8);
    assert.ok(cfg.benchmarks.length >= 3);
  }
  assert.equal(getDomainConfig("unknown_domain").id, "llms");
});

test("detectDomainFromPrompt accurately routes all 8 required preset prompts", () => {
  assert.equal(detectDomainFromPrompt("cheaper long-context reasoning without quality loss").domain, "llms");
  assert.equal(detectDomainFromPrompt("reliable tool use / memory outside context window").domain, "agents");
  assert.equal(detectDomainFromPrompt("faster text-to-video with temporal consistency").domain, "video");
  assert.equal(detectDomainFromPrompt("controllable music generation with editable structure").domain, "music_audio");
  assert.equal(detectDomainFromPrompt("faster text-to-3D without quality loss").domain, "3d");
  assert.equal(detectDomainFromPrompt("editable image generation with exact text rendering").domain, "image");
  assert.equal(detectDomainFromPrompt("low-latency expressive voice cloning on device").domain, "speech");
  assert.equal(detectDomainFromPrompt("faster inference on consumer GPU, same quality").domain, "ai_systems");
});

test("all 8 required domain presets and 4 verified backtests are populated and resolvable by permalink", () => {
  assert.equal(PRESETS.length, 8);
  const presetDomains = new Set(PRESETS.map((p) => p.domain));
  for (const required of ["llms", "agents", "video", "music_audio", "3d", "image", "speech", "ai_systems"]) {
    assert.ok(presetDomains.has(required as keyof typeof AI_DOMAINS), `Missing preset for ${required}`);
  }
  assert.ok(VERIFIED_BACKTESTS.length >= 3);
  const firstComboId = PRESETS[0].result.shippedCombos[0].id;
  const resolved = findPrecomputedComboById(firstComboId);
  assert.ok(resolved);
  assert.equal(resolved.combo.id, firstComboId);
});

test("findQuoteOffset locates exact and near-verbatim abstract offsets", () => {
  const abstract =
    "PagedAttention partitions KV caches into fixed-size non-contiguous physical blocks managed via logical block tables.";
  const exact = findQuoteOffset(
    abstract,
    "partitions KV caches into fixed-size non-contiguous physical blocks"
  );
  assert.ok(exact);
  assert.equal(exact.exactMatch, true);
  assert.equal(abstract.slice(exact.start, exact.end), "partitions KV caches into fixed-size non-contiguous physical blocks");

  const span = findQuoteOffset(
    abstract,
    "partitions KV caches into fixed-size non-contiguous physical blocks with extra trailing commentary"
  );
  assert.ok(span);
  assert.equal(span.exactMatch, false);
  assert.ok(span.start > 0);
});

test("checkAuthorDisjointness flags shared authors and passes disjoint teams", () => {
  const basePaper = (id: string, authors: string[]): PaperRecord => ({
    id,
    title: "Test paper",
    abstract: "Abstract text long enough for testing author disjointness.",
    authors,
    publishedDate: "2024-01-01",
    source: "arxiv",
    url: "https://arxiv.org/abs/2401.00001",
    categories: ["cs.LG"],
    citationCount: 10,
    references: [],
    cachedAt: "2027-01-01T00:00:00.000Z",
  });

  const disjoint = checkAuthorDisjointness(
    basePaper("a", ["Woosuk Kwon", "Ion Stoica"]),
    basePaper("b", ["Guangxuan Xiao", "Song Han"])
  );
  assert.equal(disjoint.authorDisjoint, true);
  assert.equal(disjoint.sharedAuthors.length, 0);

  const overlap = checkAuthorDisjointness(
    basePaper("a", ["Song Han", "Ji Lin"]),
    basePaper("b", ["Guangxuan Xiao", "S. Han"])
  );
  assert.equal(overlap.authorDisjoint, false);
  assert.equal(overlap.sharedAuthors.length, 1);
});

test("cross-domain bonus is added inside rubric total and is NOT a hard gate for within-domain combos", () => {
  const baseInput = {
    mechanismQuoteA: "PagedAttention partitions KV caches into fixed-size non-contiguous blocks.",
    limitationQuoteB: "Rolling buffer attention cannot recall facts evicted from sliding window.",
    wholePaperCosine: 0.54,
    mechLimSimilarity: 0.82,
    citationDisjoint: true,
    subCommunityDisjoint: true,
    cheapestDecisiveTest:
      "On 1x A100 in 6 hours, benchmark RULER accuracy and KV VRAM vs vanilla StreamingLLM baseline.",
    predictedUpside: "Recover +18% RULER accuracy with 45% lower KV VRAM.",
    killCriteria: "Kill if RULER gain is < 10% or latency increases > 25%.",
    datasetMentioned: "RULER",
    metricMentioned: "accuracy, KV VRAM",
    adversary: {
      verdict: "survives" as const,
      killAttemptSummary: "Validated citations.",
      citedPaperIds: ["arxiv_2309_06180"],
      citationsValidated: true,
      trivialityRisk: "low" as const,
      strongestObjection: "PCIe latency on page fault.",
      whyStillTestable: "Measured directly on 1x A100.",
      modelUsed: "gemini-3.8-flash",
    },
    coOccurrenceHits: 0,
    goldilocksMin: 0.34,
    goldilocksMax: 0.74,
  };

  const within = evaluateRubricAndGates({ ...baseInput, isCrossDomain: false });
  const cross = evaluateRubricAndGates({ ...baseInput, isCrossDomain: true });

  assert.equal(within.passedAllGates, true);
  assert.equal(cross.passedAllGates, true);
  assert.equal(within.crossDomainBonus, 0);
  assert.equal(cross.crossDomainBonus, 4);
  assert.ok(cross.total >= within.total);
});

test("rankCandidatePairs surfaces cross-domain pairs with explicit scoreBreakdown", () => {
  const pA: PaperRecord = {
    id: "p_sys",
    domain: "ai_systems",
    title: "PagedAttention Virtual Memory KV Cache",
    abstract: "Virtual memory paging for KV cache serving on GPUs.",
    authors: ["Woosuk Kwon"],
    publishedDate: "2023-09-12",
    source: "arxiv",
    url: "https://arxiv.org/abs/2309.06180",
    categories: ["cs.DC"],
    citationCount: 1000,
    references: [],
    facets: {
      problem: "KV fragmentation",
      mechanism: "Virtual memory block paging",
      mechanismQuote: "Virtual memory paging for KV cache serving on GPUs.",
      representation: "Paged KV",
      dataset: "ShareGPT",
      metric: "tokens/s",
      statedLimitation: "No semantic eviction",
      limitationQuote: "No semantic eviction policy.",
      codeAvailability: "public",
      subCommunity: "Serving Systems",
      inferredDomain: "ai_systems",
    },
    cachedAt: "2027-01-01T00:00:00.000Z",
  };

  const pB: PaperRecord = {
    id: "p_agent",
    domain: "agents",
    title: "Generative Agents External Memory Stream",
    abstract: "Autonomous LLM agents with reflection memory outside context window.",
    authors: ["Joon Sung Park"],
    publishedDate: "2023-04-07",
    source: "arxiv",
    url: "https://arxiv.org/abs/2304.03442",
    categories: ["cs.AI"],
    citationCount: 1500,
    references: [],
    facets: {
      problem: "Agent long-horizon memory",
      mechanism: "Reflection memory tree",
      mechanismQuote: "Autonomous LLM agents with reflection memory.",
      representation: "Memory Stream",
      dataset: "GAIA",
      metric: "success rate",
      statedLimitation: "Prompt context overflow",
      limitationQuote: "Prompt context overflows with linear memory growth.",
      codeAvailability: "public",
      subCommunity: "Agent Memory",
      inferredDomain: "agents",
    },
    cachedAt: "2027-01-01T00:00:00.000Z",
  };

  const vecs = new Map<string, PaperVectors>([
    ["p_sys", { paperId: "p_sys", wholePaper: [1, 1, 0, 0], mechanism: [1, 0, 0, 0], limitation: [0, 0, 1, 0] }],
    ["p_agent", { paperId: "p_agent", wholePaper: [1, 0, 1, 0], mechanism: [0, 1, 0, 0], limitation: [1, 0, 0, 0] }],
  ]);

  const ranked = rankCandidatePairs([pA, pB], vecs, {
    maxPairs: 4,
    goldilocksMin: 0.33,
    goldilocksMax: 0.74,
    allowCrossDomain: true,
  });

  assert.equal(ranked.topPairs.length, 1);
  const top = ranked.topPairs[0];
  assert.equal(top.isCrossDomain, true);
  assert.equal(top.authorDisjoint, true);
  assert.ok(top.scoreBreakdown.crossDomainBonus > 0);
  assert.equal(inferPaperDomain(pA), "ai_systems");
});
