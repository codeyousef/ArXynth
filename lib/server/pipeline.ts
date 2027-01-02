import { z } from "zod";
import { computeIdeaHash } from "../budget";
import {
  buildNoveltyStatusStatement,
  computeResidualNoveltyRisk,
  sanitizeNoveltyLanguage,
  validateCitedPaperIds,
} from "../citations";
import {
  detectDomainFromPrompt,
  getDomainConfig,
  inferPaperDomain,
  type AiDomainId,
} from "../domains";
import {
  checkCitationDisjointness,
  findQuoteOffset,
  rankCandidatePairs,
  type PaperVectors,
} from "../pairing";
import { evaluateRubricAndGates, selectShippedAndKilled } from "../rubric";
import {
  FACET_SCHEMA_VERSION,
  type AdversaryReport,
  type ComboRecord,
  type IdeaConstraints,
  type IdeaRunResult,
  type PaperFacets,
  type PaperRecord,
} from "../types";
import {
  findCachedIdeaByHash,
  getCachedPaper,
  isPaperCacheFresh,
  sanitizeFirestoreId,
  saveCombo,
  saveIdeaRun,
  savePaper,
} from "./firestoreRepo";
import {
  callGeminiStructured,
  embedTextsBatch,
  initRunBudgetState,
  type RunBudgetState,
} from "./geminiClient";
import {
  retrieveMultiSourcePapers,
  runNoveltyCoOccurrenceSearch,
} from "./paperSearch";

const AI_DOMAIN_ENUM = z.enum([
  "llms",
  "genai",
  "3d",
  "video",
  "music_audio",
  "image",
  "agents",
  "multimodal",
  "speech",
  "robotics",
  "ai_systems",
  "training_evals",
]);

const QueryExpansionSchema = z.object({
  queries: z.array(z.string().min(4).max(120)).min(4).max(6),
});

export const FacetItemV2Schema = z.object({
  paperId: z.string().min(1),
  problem: z.string().min(5).max(300),
  mechanism: z.string().min(8).max(400),
  mechanismQuote: z.string().min(12).max(500),
  representation: z.string().min(2).max(120),
  modality: z.string().min(2).max(120).optional(),
  architecture: z.string().min(2).max(140).optional(),
  dataset: z.string().min(2).max(160),
  benchmark: z.string().min(2).max(160).optional(),
  metric: z.string().min(2).max(160),
  statedLimitation: z.string().min(8).max(400),
  limitationQuote: z.string().min(12).max(500),
  compute: z.string().min(2).max(120).optional(),
  latency: z.string().min(2).max(120).optional(),
  codeAvailability: z.enum(["public", "partial", "none", "unknown"]),
  license: z.string().min(2).max(100).optional(),
  subCommunity: z.string().min(3).max(120),
  inferredDomain: AI_DOMAIN_ENUM.optional(),
});

const FacetBatchSchema = z.object({
  items: z.array(FacetItemV2Schema),
});

const SynthesisSchema = z.object({
  title: z.string().min(6).max(220),
  hypothesis: z.string().min(20).max(1600),
  whyAuthorsMissedIt: z.string().min(20).max(1200),
  predictedUpside: z.string().min(12).max(600),
  cheapestDecisiveTest: z.string().min(20).max(1000),
  experimentSkeleton: z.string().min(20).max(1800),
  killCriteria: z.string().min(12).max(600),
  mechanismQuoteA: z.string().min(20).max(600),
  limitationQuoteB: z.string().min(20).max(600),
});

const AdversarySchema = z.object({
  verdict: z.enum(["survives", "weakened", "killed"]),
  killAttemptSummary: z.string().min(15).max(1200),
  citedPaperIds: z.array(z.string()).max(10),
  trivialityRisk: z.enum(["low", "medium", "high"]),
  strongestObjection: z.string().min(10).max(600),
  whyStillTestable: z.string().min(10).max(600),
});

async function expandQueries(
  prompt: string,
  domain: AiDomainId,
  allowCrossDomain: boolean,
  constraints: IdeaConstraints,
  budgetState: RunBudgetState
): Promise<string[]> {
  const domainCfg = getDomainConfig(domain);

  const res = await callGeminiStructured<{ queries: string[] }>({
    route: "/api/pipeline/run",
    stage: "query_expansion",
    tier: "lite",
    budgetState,
    systemInstruction: `You are an AI research librarian for ArXynth. Expand a user's ${domainCfg.label} research idea into 4 to 6 short, focused 2-to-4-word arXiv/OpenAlex search phrases. ${
      allowCrossDomain
        ? "Include at least 1 cross-domain bridge query targeting adjacent AI fields whose mechanism could fix this bottleneck (e.g., AI systems memory paging for agents, audio codecs for video, video priors for 3D)."
        : "Keep all queries strictly within the target domain."
    } Avoid long sentences so keyword search returns 15-25 papers per query. Return strict JSON.`,
    prompt: `Target Domain: ${domainCfg.label} (${domainCfg.description})
Idea: ${prompt}
Domain Starter Templates: ${domainCfg.queryTemplates.join(" | ")}
Cross-Domain Bridge Ideas: ${domainCfg.crossDomainBridgeQueries.join(" | ")}
Constraints:
- Dataset/Benchmark: ${constraints.datasetConstraint || domainCfg.benchmarks.slice(0, 3).join(", ")}
- Compute: ${constraints.computeConstraint || domainCfg.defaultCompute}
- Must use: ${constraints.mustUse || "none"}
- Must avoid: ${constraints.mustAvoid || "none"}

Generate 4 to 6 concise 2-to-4-word keyword search queries.`,
    schema: {
      type: "object",
      properties: {
        queries: {
          type: "array",
          items: { type: "string" },
        },
      },
      required: ["queries"],
    },
  });

  if (res.ok && res.data) {
    const parsed = QueryExpansionSchema.safeParse(res.data);
    if (parsed.success) return parsed.data.queries;
  }

  const fallback = [
    ...domainCfg.queryTemplates.slice(0, 3),
    ...(allowCrossDomain ? domainCfg.crossDomainBridgeQueries.slice(0, 2) : domainCfg.queryTemplates.slice(3, 4)),
  ];
  return fallback.slice(0, 5);
}

async function extractFacetsBatched(
  papers: PaperRecord[],
  domain: AiDomainId,
  budgetState: RunBudgetState,
  onProgress?: (msg: string) => void
): Promise<{ papersWithFacets: PaperRecord[]; droppedCount: number }> {
  const domainCfg = getDomainConfig(domain);
  const toExtract: PaperRecord[] = [];
  const hydrated: PaperRecord[] = [];

  // 1. Check Firestore facet cache by canonical paper ID + v2 schema version + 7-day staleness policy
  const cachedResults = await Promise.all(papers.map((p) => getCachedPaper(p.id)));
  papers.forEach((paper, idx) => {
    const cached = cachedResults[idx];
    if (isPaperCacheFresh(cached) && cached?.facets) {
      hydrated.push({
        ...paper,
        domain: cached.domain || cached.facets.inferredDomain || paper.domain,
        facets: cached.facets,
        facetModel: cached.facetModel,
        facetSchemaVersion: cached.facetSchemaVersion || FACET_SCHEMA_VERSION,
      });
    } else {
      toExtract.push(paper);
    }
  });

  // Cap live uncached extraction to 20 papers (2 parallel batches of 10) for snappy interactive latency
  const batchTarget = toExtract.slice(0, 20);
  let droppedCount = Math.max(0, toExtract.length - batchTarget.length);

  const chunks: PaperRecord[][] = [];
  for (let i = 0; i < batchTarget.length; i += 10) {
    chunks.push(batchTarget.slice(i, i + 10));
  }

  if (chunks.length > 0) {
    onProgress?.(
      `Extracting v2 grounded facets for ${batchTarget.length} uncached papers (${hydrated.length} v2 cache hits) in ${chunks.length} parallel batch(es)...`
    );
  }

  const batchResults = await Promise.all(
    chunks.map(async (chunk, batchIdx) => {
      const inputText = chunk
        .map(
          (p) =>
            `[PAPER_ID: ${p.id}]\nTitle: ${p.title}\nCategories: ${p.categories.join(", ")}\nAbstract: ${p.abstract.slice(0, 1250)}`
        )
        .join("\n\n---\n\n");

      const extractOnce = async () =>
        callGeminiStructured<{ items: Array<PaperFacets & { paperId: string }> }>({
          route: "/api/pipeline/run",
          stage: `facet_extraction_v2_batch_${batchIdx + 1}`,
          tier: "lite",
          budgetState,
          systemInstruction: `Extract v2 structured AI research facets from each paper abstract (primary search context: ${domainCfg.label}). Every mechanismQuote and limitationQuote MUST be copied verbatim from the provided abstract so character offsets match. Classify inferredDomain accurately from the 12 AI domains so cross-domain combinations can be detected. Return strict JSON.`,
          prompt: `Extract v2 facets for these ${chunk.length} AI research papers:\n\n${inputText}`,
          schema: {
            type: "object",
            properties: {
              items: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    paperId: { type: "string" },
                    problem: { type: "string" },
                    mechanism: { type: "string" },
                    mechanismQuote: { type: "string" },
                    representation: { type: "string" },
                    modality: { type: "string" },
                    architecture: { type: "string" },
                    dataset: { type: "string" },
                    benchmark: { type: "string" },
                    metric: { type: "string" },
                    statedLimitation: { type: "string" },
                    limitationQuote: { type: "string" },
                    compute: { type: "string" },
                    latency: { type: "string" },
                    codeAvailability: {
                      type: "string",
                      enum: ["public", "partial", "none", "unknown"],
                    },
                    license: { type: "string" },
                    subCommunity: { type: "string" },
                    inferredDomain: {
                      type: "string",
                      enum: [
                        "llms",
                        "genai",
                        "3d",
                        "video",
                        "music_audio",
                        "image",
                        "agents",
                        "multimodal",
                        "speech",
                        "robotics",
                        "ai_systems",
                        "training_evals",
                      ],
                    },
                  },
                  required: [
                    "paperId",
                    "problem",
                    "mechanism",
                    "mechanismQuote",
                    "representation",
                    "modality",
                    "architecture",
                    "dataset",
                    "benchmark",
                    "metric",
                    "statedLimitation",
                    "limitationQuote",
                    "compute",
                    "latency",
                    "codeAvailability",
                    "subCommunity",
                    "inferredDomain",
                  ],
                },
              },
            },
            required: ["items"],
          },
        });

      let callRes = await extractOnce();
      let parsed = callRes.ok && callRes.data ? FacetBatchSchema.safeParse(callRes.data) : null;

      // Retry once on schema validation failure
      if (!parsed || !parsed.success) {
        callRes = await extractOnce();
        parsed = callRes.ok && callRes.data ? FacetBatchSchema.safeParse(callRes.data) : null;
      }

      if (!parsed || !parsed.success) {
        return { extracted: [] as PaperRecord[], dropped: chunk.length };
      }

      const mapById = new Map(parsed.data.items.map((it) => [it.paperId, it]));
      const extracted: PaperRecord[] = [];
      let dropped = 0;

      await Promise.all(
        chunk.map(async (paper) => {
          const item = mapById.get(paper.id);
          if (!item) {
            dropped += 1;
            return;
          }
          const { paperId: _unused, ...rawFacets } = item;
          void _unused;
          const inferredDomain =
            rawFacets.inferredDomain ||
            inferPaperDomain({
              title: paper.title,
              abstract: paper.abstract,
              categories: paper.categories,
            });

          const facets: PaperFacets = {
            ...rawFacets,
            inferredDomain,
            mechanismQuoteOffset: findQuoteOffset(paper.abstract, rawFacets.mechanismQuote),
            limitationQuoteOffset: findQuoteOffset(paper.abstract, rawFacets.limitationQuote),
            license: rawFacets.license || paper.license || "unknown",
          };

          const updated: PaperRecord = {
            ...paper,
            domain: inferredDomain,
            facets,
            facetModel: callRes.modelUsed,
            facetSchemaVersion: FACET_SCHEMA_VERSION,
            cachedAt: new Date().toISOString(),
          };
          extracted.push(updated);
          await savePaper(updated);
        })
      );

      return { extracted, dropped };
    })
  );

  for (const res of batchResults) {
    hydrated.push(...res.extracted);
    droppedCount += res.dropped;
  }

  return { papersWithFacets: hydrated, droppedCount };
}

export async function runResearchPipeline(params: {
  prompt: string;
  domain?: AiDomainId;
  allowCrossDomain?: boolean;
  presetKey?: string;
  constraints: IdeaConstraints;
  forceLive?: boolean;
  onProgress?: (message: string) => void;
}): Promise<IdeaRunResult> {
  const autoDetection = detectDomainFromPrompt(params.prompt);
  const domain: AiDomainId = params.domain || autoDetection.domain;
  const allowCrossDomain = params.allowCrossDomain ?? true;
  const domainCfg = getDomainConfig(domain);

  const hashConstraints: IdeaConstraints = {
    ...params.constraints,
    mustUse: `${params.constraints.mustUse || ""}|dom:${domain}|xdom:${allowCrossDomain ? 1 : 0}`,
  };
  const ideaHash = computeIdeaHash(params.prompt, hashConstraints);

  // 1. Check Firestore hash cache unless user explicitly forced a fresh live run
  if (!params.forceLive) {
    const cached = await findCachedIdeaByHash(ideaHash);
    if (cached && cached.combos.length > 0) {
      const shippedCombos = cached.combos
        .filter((c) => c.status === "shipped")
        .sort((a, b) => b.rubric.total - a.rubric.total);
      const killedCombos = cached.combos.filter((c) => c.status === "killed");
      const ideaData = cached.idea as Record<string, unknown>;
      return {
        ideaId: String(ideaData.id || `idea_${ideaHash}`),
        ideaHash,
        domain: (ideaData.domain as AiDomainId) || domain,
        autoDetectedDomain: (ideaData.autoDetectedDomain as AiDomainId) || autoDetection.domain,
        allowCrossDomain:
          typeof ideaData.allowCrossDomain === "boolean"
            ? ideaData.allowCrossDomain
            : allowCrossDomain,
        prompt: params.prompt,
        presetKey: params.presetKey,
        constraints: params.constraints,
        expandedQueries: (ideaData.expandedQueries as string[]) || [],
        sourceStatus: (ideaData.sourceStatus as IdeaRunResult["sourceStatus"]) || {
          arxiv: { source: "arxiv", status: "ok", count: 0, note: "Served from Firestore cache." },
          semanticScholar: { source: "semantic_scholar", status: "skipped", count: 0, note: "Cached." },
          openAlex: { source: "openalex", status: "skipped", count: 0, note: "Cached." },
          degradedToArxivOnly: false,
        },
        funnel: {
          ...((ideaData.funnel as IdeaRunResult["funnel"]) || {
            domain,
            queriesExpanded: 0,
            papersRetrieved: 0,
            papersAfterDedupe: 0,
            facetsExtracted: 0,
            facetsDropped: 0,
            candidatePairsEvaluated: 0,
            goldilocksPairs: 0,
            crossDomainPairs: 0,
            synthesizedCandidates: cached.combos.length,
            adversaryVetted: cached.combos.length,
            killedCount: killedCombos.length,
            shippedCount: shippedCombos.length,
            flashCallsUsed: 0,
            liteCallsUsed: 0,
            embedCallsUsed: 0,
          }),
          fromCache: true,
        },
        papers: [],
        shippedCombos,
        killedCombos,
        createdAt: String(ideaData.createdAt || new Date().toISOString()),
      };
    }
  }

  const budgetState = await initRunBudgetState();
  const ideaId = sanitizeFirestoreId(`idea_${ideaHash}_${Date.now().toString(36)}`);
  const todayStr = new Date().toISOString().slice(0, 10);

  // 2. Query expansion via Flash-Lite (domain-aware + cross-domain bridge)
  params.onProgress?.(
    `Step 1/5: Expanding ${domainCfg.label} queries${allowCrossDomain ? " (+ cross-domain bridge)" : ""} with Gemini Flash-Lite...`
  );
  const expandedQueries = await expandQueries(
    params.prompt,
    domain,
    allowCrossDomain,
    params.constraints,
    budgetState
  );

  // 3. Multi-source retrieval (arXiv 3s queue + Semantic Scholar + OpenAlex)
  params.onProgress?.(
    `Step 2/5: Retrieving ${domainCfg.label} papers across arXiv (1 req/3s queue), Semantic Scholar, and OpenAlex (${expandedQueries.length} queries)...`
  );
  const retrieval = await retrieveMultiSourcePapers(expandedQueries, {
    domain,
    allowCrossDomain,
  });

  // 4. Batched v2 facet extraction (10/call, v2 cache + 7-day staleness check in Firestore `papers`)
  params.onProgress?.(
    `Step 3/5: Deduplicated ${retrieval.papers.length} papers — loading v2 cached facets & extracting uncached batches...`
  );
  const { papersWithFacets, droppedCount } = await extractFacetsBatched(
    retrieval.papers,
    domain,
    budgetState,
    params.onProgress
  );

  // Compute domain breakdown across extracted corpus
  const domainBreakdown: Record<string, number> = {};
  for (const p of papersWithFacets) {
    const d = p.facets?.inferredDomain || p.domain || domain;
    domainBreakdown[d] = (domainBreakdown[d] || 0) + 1;
  }

  // 5. Deterministic pairing v2: separate whole/mechanism/limitation embeddings + domain Goldilocks + cross-domain bonus
  params.onProgress?.(
    `Step 4/5: Embedding ${papersWithFacets.length} papers & scoring Goldilocks [${domainCfg.goldilocksMin.toFixed(2)}–${domainCfg.goldilocksMax.toFixed(2)}] + cross-domain pairs...`
  );
  const wholeTexts = papersWithFacets.map((p) => `${p.title}. ${p.abstract.slice(0, 800)}`);
  const mechTexts = papersWithFacets.map((p) => p.facets?.mechanism || p.title);
  const limTexts = papersWithFacets.map(
    (p) => p.facets?.statedLimitation || p.abstract.slice(0, 400)
  );

  const [wholeEmbed, mechEmbed, limEmbed] = await Promise.all([
    embedTextsBatch({
      texts: wholeTexts,
      route: "/api/pipeline/run",
      stage: "embed_whole_papers",
      budgetState,
    }),
    embedTextsBatch({
      texts: mechTexts,
      route: "/api/pipeline/run",
      stage: "embed_mechanisms",
      budgetState,
    }),
    embedTextsBatch({
      texts: limTexts,
      route: "/api/pipeline/run",
      stage: "embed_limitations",
      budgetState,
    }),
  ]);

  const vectorsByPaperId = new Map<string, PaperVectors>();
  papersWithFacets.forEach((p, idx) => {
    vectorsByPaperId.set(p.id, {
      paperId: p.id,
      wholePaper: wholeEmbed.vectors[idx] || [],
      mechanism: mechEmbed.vectors[idx] || [],
      limitation: limEmbed.vectors[idx] || [],
    });
  });

  const pairRanking = rankCandidatePairs(papersWithFacets, vectorsByPaperId, {
    maxPairs: 5,
    goldilocksMin: domainCfg.goldilocksMin,
    goldilocksMax: domainCfg.goldilocksMax,
    allowCrossDomain,
    targetDomain: domain,
  });
  const topPairsToSynthesize = pairRanking.topPairs.slice(0, 3); // Hard cap: 3 synthesis + 3 adversary = 6 Flash calls!

  const retrievedPoolIds = new Set<string>();
  for (const p of papersWithFacets) {
    retrievedPoolIds.add(p.id);
    if (p.arxivId) retrievedPoolIds.add(p.arxivId);
  }

  const poolSummaryForAdversary = papersWithFacets
    .slice(0, 25)
    .map((p) => `- [${p.id}${p.arxivId ? ` / arXiv:${p.arxivId}` : ""}] ${p.title}`)
    .join("\n");

  // 6a. Parallel Combination Synthesis (Flash calls #1..3)
  params.onProgress?.(
    `Step 5/5: Synthesizing top ${topPairsToSynthesize.length} Goldilocks pair(s) & running adversarial novelty vetting...`
  );

  const synthesizedPairs = await Promise.all(
    topPairsToSynthesize.map(async (pair, idx) => {
      const fA = pair.paperA.facets!;
      const fB = pair.paperB.facets!;
      const domA = getDomainConfig(pair.paperADomain);
      const domB = getDomainConfig(pair.paperBDomain);
      const crossDomainNote = pair.isCrossDomain
        ? `CROSS-DOMAIN TRANSFER: Paper A (${domA.shortLabel}) mechanism fixes Paper B (${domB.shortLabel}) limitation.`
        : `Within-domain disjoint sub-communities: ${fA.subCommunity} -> ${fB.subCommunity}.`;

      const synthRes = await callGeminiStructured<z.infer<typeof SynthesisSchema>>({
        route: "/api/pipeline/run",
        stage: `combo_synthesis_${idx + 1}`,
        tier: "flash",
        budgetState,
        systemInstruction: `You are a rigorous AI research architect for ArXynth (${domainCfg.label}). Synthesize a concrete, falsifiable cross-paper combination where Paper A's mechanism addresses Paper B's stated limitation. NEVER claim 'novel' or 'discovery'—frame strictly as a testable candidate lead. Copy mechanismQuoteA and limitationQuoteB verbatim from the provided abstracts. In cheapestDecisiveTest, explicitly name: (1) a domain benchmark/dataset (${domainCfg.benchmarks.join(", ")}), (2) quantitative metric(s) (${domainCfg.metrics.join(", ")}), (3) an explicit comparison vs. Paper B baseline, and (4) a <= 1 day single-GPU runtime (e.g., "within 8 hours on 1x A100/RTX 4090"). Include numeric thresholds in both predictedUpside and killCriteria. Return strict JSON.`,
        prompt: `User Idea: ${params.prompt}
Target Domain: ${domainCfg.label}
${crossDomainNote}
Constraints: Dataset=${params.constraints.datasetConstraint || domainCfg.benchmarks.slice(0, 3).join("/")}, Compute=${params.constraints.computeConstraint || domainCfg.defaultCompute}, MustUse=${params.constraints.mustUse || "none"}, MustAvoid=${params.constraints.mustAvoid || "none"}.

PAPER A (Mechanism Source — ${domA.label}):
ID: ${pair.paperA.id}
Title: ${pair.paperA.title}
Mechanism: ${fA.mechanism}
Architecture/Modality: ${fA.architecture || fA.representation} / ${fA.modality || domA.shortLabel}
Mechanism Quote: "${fA.mechanismQuote}"
Abstract: ${pair.paperA.abstract.slice(0, 1200)}

PAPER B (Limitation Target — ${domB.label}):
ID: ${pair.paperB.id}
Title: ${pair.paperB.title}
Stated Limitation: ${fB.statedLimitation}
Limitation Quote: "${fB.limitationQuote}"
Benchmark/Dataset/Metric: ${fB.benchmark || fB.dataset} / ${fB.metric}
Abstract: ${pair.paperB.abstract.slice(0, 1200)}

Whole-paper cosine: ${pair.wholePaperCosine} (Goldilocks ${pair.goldilocksBandUsed[0]}–${pair.goldilocksBandUsed[1]}) | Mechanism->Limitation cosine: ${pair.mechLimSimilarity} | Citation disjoint: ${pair.citationDisjoint} | Author disjoint: ${pair.authorDisjoint}`,
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            hypothesis: { type: "string" },
            whyAuthorsMissedIt: { type: "string" },
            predictedUpside: { type: "string" },
            cheapestDecisiveTest: { type: "string" },
            experimentSkeleton: { type: "string" },
            killCriteria: { type: "string" },
            mechanismQuoteA: { type: "string" },
            limitationQuoteB: { type: "string" },
          },
          required: [
            "title",
            "hypothesis",
            "whyAuthorsMissedIt",
            "predictedUpside",
            "cheapestDecisiveTest",
            "experimentSkeleton",
            "killCriteria",
            "mechanismQuoteA",
            "limitationQuoteB",
          ],
        },
      });

      const parsedSynth =
        synthRes.ok && synthRes.data ? SynthesisSchema.safeParse(synthRes.data) : null;
      if (!parsedSynth || !parsedSynth.success) return null;

      return { pair, idx, fA, fB, synth: parsedSynth.data, synthModelUsed: synthRes.modelUsed };
    })
  );

  const validSynthesized = synthesizedPairs.filter(
    (item): item is NonNullable<typeof item> => item !== null
  );

  // 6b. Parallel Separate Adversary Vetting (Flash calls #4..6) + Novelty Co-Occurrence Checks
  const evaluatedCombos = await Promise.all(
    validSynthesized.map(async ({ pair, idx, fA, fB, synth, synthModelUsed }) => {
      const domA = getDomainConfig(pair.paperADomain);
      const domB = getDomainConfig(pair.paperBDomain);
      const crossDomainJumpLabel = pair.isCrossDomain
        ? `${domA.shortLabel} → ${domB.shortLabel}`
        : undefined;

      const runAdversary = async (extraWarning = "") =>
        callGeminiStructured<z.infer<typeof AdversarySchema>>({
          route: "/api/pipeline/run",
          stage: `adversary_kill_${idx + 1}`,
          tier: "flash",
          budgetState,
          systemInstruction: `You are a calibrated, evidence-driven adversarial peer reviewer for ${domainCfg.label} research combinations. Evaluate honestly using three verdicts:
- "killed": ONLY if (a) a specific paper in RETRIEVED PAPER POOL already combines both mechanisms, (b) Paper A and Paper B are trivially the same method/architecture, or (c) there is a hard structural incompatibility that makes the 1-day test impossible or meaningless.
- "weakened": There are real domain-transfer risks, engineering overhead, or adjacent methods in the pool, BUT no exact overlap was found and the <= 1 day decisive test can still cleanly falsify the hypothesis.
- "survives": Paper A's mechanism plausibly addresses Paper B's stated limitation across disjoint communities with no direct overlap in the retrieved pool and a clean 1-day test.
CRITICAL RULE: Every ID in citedPaperIds MUST be copied verbatim from the RETRIEVED PAPER POOL below (or leave citedPaperIds as [] if no pool paper is relevant). Never invent outside paper IDs. Return strict JSON.`,
          prompt: `${extraWarning}
PROPOSED COMBINATION:
Title: ${synth.title}
Domain Transfer: ${crossDomainJumpLabel || `${domB.shortLabel} (within-domain)`}
Paper A: ${pair.paperA.id} (${pair.paperA.title})
Paper B: ${pair.paperB.id} (${pair.paperB.title})
Hypothesis: ${synth.hypothesis}
Decisive Test: ${synth.cheapestDecisiveTest}
Predicted Upside: ${synth.predictedUpside}
Kill Criteria: ${synth.killCriteria}

RETRIEVED PAPER POOL (ONLY CITE IDs FROM THIS LIST):
${poolSummaryForAdversary}`,
          schema: {
            type: "object",
            properties: {
              verdict: { type: "string", enum: ["survives", "weakened", "killed"] },
              killAttemptSummary: { type: "string" },
              citedPaperIds: { type: "array", items: { type: "string" } },
              trivialityRisk: { type: "string", enum: ["low", "medium", "high"] },
              strongestObjection: { type: "string" },
              whyStillTestable: { type: "string" },
            },
            required: [
              "verdict",
              "killAttemptSummary",
              "citedPaperIds",
              "trivialityRisk",
              "strongestObjection",
              "whyStillTestable",
            ],
          },
        });

      const [advInitial, noveltySearch] = await Promise.all([
        runAdversary(),
        runNoveltyCoOccurrenceSearch(fA.mechanism, fB.statedLimitation, domain),
      ]);

      let advRes = advInitial;
      let parsedAdv = advRes.ok && advRes.data ? AdversarySchema.safeParse(advRes.data) : null;
      let citationCheck = parsedAdv?.success
        ? validateCitedPaperIds(parsedAdv.data.citedPaperIds, retrievedPoolIds)
        : { valid: false, validIds: [], invalidIds: ["parse_failed"] };

      if (!parsedAdv?.success || !citationCheck.valid) {
        advRes = await runAdversary(
          `PREVIOUS OUTPUT REJECTED: You cited invalid IDs (${citationCheck.invalidIds.join(", ")}). ONLY cite IDs verbatim from RETRIEVED PAPER POOL.\n`
        );
        parsedAdv = advRes.ok && advRes.data ? AdversarySchema.safeParse(advRes.data) : null;
        citationCheck = parsedAdv?.success
          ? validateCitedPaperIds(parsedAdv.data.citedPaperIds, retrievedPoolIds)
          : { valid: false, validIds: [], invalidIds: ["retry_failed"] };
      }

      const adversary: AdversaryReport = parsedAdv?.success
        ? {
            verdict: parsedAdv.data.verdict,
            killAttemptSummary: sanitizeNoveltyLanguage(parsedAdv.data.killAttemptSummary),
            citedPaperIds: citationCheck.validIds,
            citationsValidated: citationCheck.valid,
            trivialityRisk: parsedAdv.data.trivialityRisk,
            strongestObjection: sanitizeNoveltyLanguage(parsedAdv.data.strongestObjection),
            whyStillTestable: sanitizeNoveltyLanguage(parsedAdv.data.whyStillTestable),
            modelUsed: advRes.modelUsed,
          }
        : {
            verdict: "killed",
            killAttemptSummary:
              "Adversary output discarded after failing citation ID validation twice.",
            citedPaperIds: [],
            citationsValidated: false,
            trivialityRisk: "high",
            strongestObjection: "Citation integrity could not be verified against retrieved pool.",
            whyStillTestable: "Discarded by citation guard.",
            modelUsed: advRes.modelUsed,
          };

      const citationOverlap = checkCitationDisjointness(pair.paperA, pair.paperB);
      const searchedSources = ["arXiv"];
      if (retrieval.sourceStatus.semanticScholar.status === "ok") {
        searchedSources.push("Semantic Scholar");
      }
      if (retrieval.sourceStatus.openAlex.status === "ok") searchedSources.push("OpenAlex");

      const mechQuote = synth.mechanismQuoteA || fA.mechanismQuote;
      const limQuote = synth.limitationQuoteB || fB.limitationQuote;

      const rubric = evaluateRubricAndGates({
        mechanismQuoteA: mechQuote,
        limitationQuoteB: limQuote,
        wholePaperCosine: pair.wholePaperCosine,
        mechLimSimilarity: pair.mechLimSimilarity,
        citationDisjoint: pair.citationDisjoint,
        subCommunityDisjoint: pair.subCommunityDisjoint,
        cheapestDecisiveTest: synth.cheapestDecisiveTest,
        predictedUpside: synth.predictedUpside,
        killCriteria: synth.killCriteria,
        datasetMentioned: fB.benchmark || fB.dataset,
        metricMentioned: fB.metric,
        adversary,
        coOccurrenceHits: noveltySearch.coOccurrenceHits,
        goldilocksMin: pair.goldilocksBandUsed[0],
        goldilocksMax: pair.goldilocksBandUsed[1],
        isCrossDomain: pair.isCrossDomain,
      });

      const residualRisk = computeResidualNoveltyRisk({
        coOccurrenceHits: noveltySearch.coOccurrenceHits,
        adversaryVerdict: adversary.verdict,
        adversaryTrivialityRisk: adversary.trivialityRisk,
        degradedToArxivOnly: retrieval.sourceStatus.degradedToArxivOnly,
      });

      const comboId = sanitizeFirestoreId(`combo_${ideaHash}_${idx + 1}_${Date.now().toString(36)}`);
      const comboRecord: ComboRecord = {
        id: comboId,
        ideaId,
        ideaHash,
        domain,
        paperADomain: pair.paperADomain,
        paperBDomain: pair.paperBDomain,
        isCrossDomain: pair.isCrossDomain,
        crossDomainJumpLabel,
        title: sanitizeNoveltyLanguage(synth.title),
        paperAId: pair.paperA.id,
        paperATitle: pair.paperA.title,
        paperAUrl: pair.paperA.url,
        paperAPublishedDate: pair.paperA.publishedDate,
        paperBId: pair.paperB.id,
        paperBTitle: pair.paperB.title,
        paperBUrl: pair.paperB.url,
        paperBPublishedDate: pair.paperB.publishedDate,
        hypothesis: sanitizeNoveltyLanguage(synth.hypothesis),
        whyAuthorsMissedIt: sanitizeNoveltyLanguage(synth.whyAuthorsMissedIt),
        predictedUpside: sanitizeNoveltyLanguage(synth.predictedUpside),
        cheapestDecisiveTest: sanitizeNoveltyLanguage(synth.cheapestDecisiveTest),
        experimentSkeleton: sanitizeNoveltyLanguage(synth.experimentSkeleton),
        killCriteria: sanitizeNoveltyLanguage(synth.killCriteria),
        mechanismQuoteA: mechQuote,
        mechanismQuoteOffsetA:
          findQuoteOffset(pair.paperA.abstract, mechQuote) || fA.mechanismQuoteOffset,
        limitationQuoteB: limQuote,
        limitationQuoteOffsetB:
          findQuoteOffset(pair.paperB.abstract, limQuote) || fB.limitationQuoteOffset,
        wholePaperCosine: pair.wholePaperCosine,
        mechLimSimilarity: pair.mechLimSimilarity,
        citationDisjoint: pair.citationDisjoint,
        authorDisjoint: pair.authorDisjoint,
        pairScoreBreakdown: pair.scoreBreakdown,
        rubric,
        adversary,
        noveltyReport: {
          checkedAsOfDate: todayStr,
          statusStatement: buildNoveltyStatusStatement(
            noveltySearch.coOccurrenceHits,
            todayStr,
            searchedSources
          ),
          searchesRun: noveltySearch.searchesRun,
          coOccurrenceHits: noveltySearch.coOccurrenceHits,
          citationOverlapCheck: {
            aCitesB: citationOverlap.aCitesB,
            bCitesA: citationOverlap.bCitesA,
            sharedThirdPaperCount: citationOverlap.sharedThirdPaperCount,
          },
          closestPriorArt: noveltySearch.matchedPapers.map((mp) => ({
            paperId: mp.id,
            title: mp.title,
            url: mp.url,
            publishedDate: mp.publishedDate,
            whyNotSame:
              "Matched keyword co-occurrence in arXiv; verify whether exact mechanism-to-limitation transfer was benchmarked.",
          })),
          residualRisk,
        },
        status: "shipped",
        killReasons: rubric.killReasons,
        modelUsed: synthModelUsed,
        createdAt: new Date().toISOString(),
      };
      return comboRecord;
    })
  );

  const { shipped, killed } = selectShippedAndKilled(evaluatedCombos);

  const runResult: IdeaRunResult = {
    ideaId,
    ideaHash,
    domain,
    autoDetectedDomain: autoDetection.domain,
    allowCrossDomain,
    prompt: params.prompt,
    presetKey: params.presetKey,
    constraints: params.constraints,
    expandedQueries,
    sourceStatus: retrieval.sourceStatus,
    funnel: {
      domain,
      queriesExpanded: expandedQueries.length,
      papersRetrieved: retrieval.rawCount,
      papersAfterDedupe: retrieval.papers.length,
      facetsExtracted: papersWithFacets.length,
      facetsDropped: droppedCount,
      candidatePairsEvaluated: pairRanking.allEvaluatedCount,
      goldilocksPairs: pairRanking.goldilocksCount,
      crossDomainPairs: pairRanking.crossDomainCount,
      synthesizedCandidates: evaluatedCombos.length,
      adversaryVetted: evaluatedCombos.length,
      killedCount: killed.length,
      shippedCount: shipped.length,
      flashCallsUsed: budgetState.runFlashCallsUsed,
      liteCallsUsed: budgetState.runLiteCallsUsed,
      embedCallsUsed: budgetState.runEmbedCallsUsed,
      fromCache: false,
      fallbackNotice:
        budgetState.fallbackNotices.length > 0
          ? Array.from(new Set(budgetState.fallbackNotices)).join(" ")
          : undefined,
      domainBreakdown,
    },
    papers: papersWithFacets.slice(0, 40),
    shippedCombos: shipped,
    killedCombos: killed,
    createdAt: new Date().toISOString(),
  };

  // Persist to Firestore `ideas` and `combos`
  await saveIdeaRun(runResult);
  await Promise.all([...shipped, ...killed].map((c) => saveCombo(c)));

  return runResult;
}
