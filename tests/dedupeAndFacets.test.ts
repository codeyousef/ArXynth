import test from "node:test";
import assert from "node:assert/strict";
import { dedupeAndRankPapers, extractCodeUrl } from "../lib/server/paperSearch";
import { isPaperCacheFresh } from "../lib/server/firestoreRepo";
import { FacetItemV2Schema } from "../lib/server/pipeline";
import { FACET_SCHEMA_VERSION, type PaperRecord } from "../lib/types";

function makePaper(overrides: Partial<PaperRecord>): PaperRecord {
  return {
    id: "p_default",
    title: "Default AI Paper",
    abstract:
      "A detailed abstract describing neural language model inference optimization with github.com/org/repo code.",
    authors: ["Alice Researcher"],
    publishedDate: "2024-05-01",
    source: "arxiv",
    url: "https://arxiv.org/abs/2405.00001",
    categories: ["cs.LG"],
    citationCount: 20,
    references: [],
    cachedAt: new Date().toISOString(),
    ...overrides,
  };
}

test("dedupeAndRankPapers deduplicates by DOI, arXiv ID, S2 ID, and normalized title while merging richer metadata", () => {
  const pArxiv = makePaper({
    id: "arxiv_2309_06180",
    arxivId: "2309.06180",
    title: "Efficient Memory Management with PagedAttention",
    citationCount: 0,
    references: [],
  });
  const pS2Dup = makePaper({
    id: "s2_dup_1",
    arxivId: "2309.06180",
    s2PaperId: "s2_abc",
    doi: "10.1145/3600006.3613165",
    title: "Efficient Memory Management with PagedAttention!",
    citationCount: 1650,
    references: ["2205.14135"],
    source: "semantic_scholar",
  });
  const pOaDoiDup = makePaper({
    id: "oa_dup_1",
    doi: "https://doi.org/10.1145/3600006.3613165",
    openAlexId: "W123456",
    title: "PagedAttention (Conference Version)",
    license: "cc-by",
    source: "openalex",
  });
  const pDistinct = makePaper({
    id: "arxiv_2309_17453",
    arxivId: "2309.17453",
    title: "Efficient Streaming Language Models with Attention Sinks",
    abstract:
      "Long-context language model decoding with attention sinks and rolling KV cache. Code at https://github.com/mit-han-lab/streaming-llm.",
    citationCount: 820,
  });

  const out = dedupeAndRankPapers([pArxiv, pS2Dup, pOaDoiDup, pDistinct], "llms", 10);
  assert.equal(out.length, 2);

  const mergedPaged = out.find((p) => p.arxivId === "2309.06180");
  assert.ok(mergedPaged);
  assert.equal(mergedPaged.citationCount, 1650);
  assert.equal(mergedPaged.references.length, 1);
  assert.equal(mergedPaged.openAlexId, "W123456");
  assert.equal(mergedPaged.license, "cc-by");

  const streaming = out.find((p) => p.arxivId === "2309.17453");
  assert.ok(streaming?.codeUrl?.includes("github.com/mit-han-lab/streaming-llm"));
});

test("extractCodeUrl extracts GitHub and Hugging Face URLs cleanly", () => {
  assert.equal(
    extractCodeUrl("Code available at https://github.com/vllm-project/vllm."),
    "https://github.com/vllm-project/vllm"
  );
  assert.equal(
    extractCodeUrl("Weights hosted on https://huggingface.co/meta-llama/Llama-3)."),
    "https://huggingface.co/meta-llama/Llama-3"
  );
  assert.equal(extractCodeUrl("No repository link in this abstract."), undefined);
});

test("FacetItemV2Schema validates full v2 facet fields and rejects incomplete records", () => {
  const valid = FacetItemV2Schema.safeParse({
    paperId: "arxiv_2309_06180",
    problem: "KV cache memory fragmentation in LLM serving",
    mechanism: "Virtual memory block table partitioning of KV caches",
    mechanismQuote: "PagedAttention partitions KV caches into fixed-size non-contiguous blocks.",
    representation: "Paged KV Blocks",
    modality: "Text / Systems",
    architecture: "Block-Table Attention Engine",
    dataset: "ShareGPT",
    benchmark: "ShareGPT serving trace",
    metric: "tokens/s, KV VRAM",
    statedLimitation: "Optimizes memory layout without semantic eviction policy",
    limitationQuote: "Does not decide which semantic memories should be evicted or archived.",
    compute: "1x A100 80GB",
    latency: "2-4x higher throughput",
    codeAvailability: "public",
    license: "Apache-2.0",
    subCommunity: "LLM Serving Systems",
    inferredDomain: "ai_systems",
  });
  assert.equal(valid.success, true);

  const invalid = FacetItemV2Schema.safeParse({
    paperId: "arxiv_1",
    problem: "hi",
  });
  assert.equal(invalid.success, false);
});

test("isPaperCacheFresh enforces v2 schema version and 7-day staleness TTL", () => {
  const now = Date.now();
  const fresh = makePaper({
    facetSchemaVersion: FACET_SCHEMA_VERSION,
    cachedAt: new Date(now - 1000 * 60 * 60 * 24).toISOString(),
    facets: {
      problem: "p",
      mechanism: "Virtual memory block table",
      mechanismQuote: "quote A here",
      representation: "KV",
      dataset: "ShareGPT",
      metric: "tokens/s",
      statedLimitation: "No semantic eviction",
      limitationQuote: "quote B here",
      codeAvailability: "public",
      subCommunity: "Systems",
    },
  });
  assert.equal(isPaperCacheFresh(fresh, now), true);

  const oldSchema = { ...fresh, facetSchemaVersion: "v1" };
  assert.equal(isPaperCacheFresh(oldSchema, now), false);

  const stale = {
    ...fresh,
    cachedAt: new Date(now - 1000 * 60 * 60 * 24 * 10).toISOString(),
  };
  assert.equal(isPaperCacheFresh(stale, now), false);
});
