import { z } from "zod";
import { computeIdeaHash } from "../budget";
import {
  buildNoveltyStatusStatement,
  computeResidualNoveltyRisk,
  sanitizeNoveltyLanguage,
  validateCitedPaperIds,
} from "../citations";
import {
  checkCitationDisjointness,
  rankCandidatePairs,
  type PaperVectors,
} from "../pairing";
import { evaluateRubricAndGates, selectShippedAndKilled } from "../rubric";
import type {
  AdversaryReport,
  ComboRecord,
  IdeaConstraints,
  IdeaRunResult,
  PaperFacets,
  PaperRecord,
} from "../types";
import {
  findCachedIdeaByHash,
  getCachedPaper,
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

const QueryExpansionSchema = z.object({
  queries: z.array(z.string().min(4).max(120)).min(4).max(6),
});

const FacetItemSchema = z.object({
  paperId: z.string().min(1),
  problem: z.string().min(5).max(300),
  mechanism: z.string().min(8).max(400),
  mechanismQuote: z.string().min(12).max(500),
  representation: z.string().min(2).max(120),
  dataset: z.string().min(2).max(160),
  metric: z.string().min(2).max(160),
  statedLimitation: z.string().min(8).max(400),
  limitationQuote: z.string().min(12).max(500),
  codeAvailability: z.enum(["public", "partial", "none", "unknown"]),
  subCommunity: z.string().min(3).max(120),
});

const FacetBatchSchema = z.object({
  items: z.array(FacetItemSchema),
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
  constraints: IdeaConstraints,
  budgetState: RunBudgetState
): Promise<string[]> {
  const res = await callGeminiStructured<{ queries: string[] }>({
    route: "/api/pipeline/run",
    stage: "query_expansion",
    tier: "lite",
    budgetState,
    systemInstruction:
      "You are a 3D generation research librarian. Expand a user's 3D generation research idea into 4 to 6 short, focused 2-to-4-word arXiv search phrases (for example: '3D mesh generation', 'quad mesh topology', 'Gaussian splatting 3D', 'single image 3D'). Avoid long sentences so arXiv keyword search returns 15-25 papers per query. Return strict JSON.",
    prompt: `Idea: ${prompt}
Constraints:
- Dataset: ${constraints.datasetConstraint || "any standard 3D benchmark (T3Bench, Objaverse, GSO)"}
- Compute: ${constraints.computeConstraint || "single A100 <= 1 day"}
- Must use: ${constraints.mustUse || "none"}
- Must avoid: ${constraints.mustAvoid || "none"}

Generate 4 to 6 concise 2-to-4-word keyword search queries specifically within 3D generation research.`,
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

  // Fallback queries strictly derived from user prompt if budget exhausted
  const base = prompt.replace(/[^\w\s-]/g, " ").trim().split(/\s+/).slice(0, 6).join(" ");
  return [
    `${base} 3D generation`,
    `${base} 3D Gaussian splatting`,
    `${base} mesh synthesis diffusion`,
    `${base} text-to-3D efficiency`,
  ];
}

async function extractFacetsBatched(
  papers: PaperRecord[],
  budgetState: RunBudgetState,
  onProgress?: (msg: string) => void
): Promise<{ papersWithFacets: PaperRecord[]; droppedCount: number }> {
  const toExtract: PaperRecord[] = [];
  const hydrated: PaperRecord[] = [];

  // 1. Check Firestore facet cache by canonical paper ID in parallel
  const cachedResults = await Promise.all(papers.map((p) => getCachedPaper(p.id)));
  papers.forEach((paper, idx) => {
    const cached = cachedResults[idx];
    if (cached?.facets?.mechanism && cached.facets.statedLimitation) {
      hydrated.push({
        ...paper,
        facets: cached.facets,
        facetModel: cached.facetModel,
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
      `Extracting grounded facets for ${batchTarget.length} uncached papers (${hydrated.length} cache hits) in ${chunks.length} parallel batch(es)...`
    );
  }

  const batchResults = await Promise.all(
    chunks.map(async (chunk, batchIdx) => {
      const inputText = chunk
        .map(
          (p) =>
            `[PAPER_ID: ${p.id}]\nTitle: ${p.title}\nAbstract: ${p.abstract.slice(0, 1200)}`
        )
        .join("\n\n---\n\n");

      const extractOnce = async () =>
        callGeminiStructured<{ items: Array<PaperFacets & { paperId: string }> }>({
          route: "/api/pipeline/run",
          stage: `facet_extraction_batch_${batchIdx + 1}`,
          tier: "lite",
          budgetState,
          systemInstruction:
            "Extract structured 3D generation research facets from each paper abstract. Every mechanismQuote and limitationQuote MUST be grounded verbatim or near-verbatim in the abstract. Never invent claims not present in the abstract. Return strict JSON.",
          prompt: `Extract facets for these ${chunk.length} 3D generation papers:\n\n${inputText}`,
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
                    dataset: { type: "string" },
                    metric: { type: "string" },
                    statedLimitation: { type: "string" },
                    limitationQuote: { type: "string" },
                    codeAvailability: {
                      type: "string",
                      enum: ["public", "partial", "none", "unknown"],
                    },
                    subCommunity: { type: "string" },
                  },
                  required: [
                    "paperId",
                    "problem",
                    "mechanism",
                    "mechanismQuote",
                    "representation",
                    "dataset",
                    "metric",
                    "statedLimitation",
                    "limitationQuote",
                    "codeAvailability",
                    "subCommunity",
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
          const { paperId: _unused, ...facets } = item;
          void _unused;
          const updated: PaperRecord = {
            ...paper,
            facets,
            facetModel: callRes.modelUsed,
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
  presetKey?: string;
  constraints: IdeaConstraints;
  forceLive?: boolean;
  onProgress?: (message: string) => void;
}): Promise<IdeaRunResult> {
  const ideaHash = computeIdeaHash(params.prompt, params.constraints);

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
            queriesExpanded: 0,
            papersRetrieved: 0,
            papersAfterDedupe: 0,
            facetsExtracted: 0,
            facetsDropped: 0,
            candidatePairsEvaluated: 0,
            goldilocksPairs: 0,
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

  // 2. Query expansion via Flash-Lite
  params.onProgress?.("Step 1/5: Expanding 3D research queries with Gemini Flash-Lite...");
  const expandedQueries = await expandQueries(params.prompt, params.constraints, budgetState);

  // 3. Multi-source retrieval (arXiv 3s queue + S2 + OpenAlex with graceful 429 fallback)
  params.onProgress?.(
    `Step 2/5: Retrieving 3D papers across arXiv (1 req/3s queue), Semantic Scholar, and OpenAlex (${expandedQueries.length} queries)...`
  );
  const retrieval = await retrieveMultiSourcePapers(expandedQueries);

  // 4. Batched facet extraction (10/call, cache hit reuse in Firestore `papers`)
  params.onProgress?.(
    `Step 3/5: Deduplicated ${retrieval.papers.length} papers — loading cached facets & extracting uncached batches...`
  );
  const { papersWithFacets, droppedCount } = await extractFacetsBatched(
    retrieval.papers,
    budgetState,
    params.onProgress
  );

  // 5. Deterministic pairing: embed whole-paper, mechanism, and limitation separately
  params.onProgress?.(
    `Step 4/5: Embedding ${papersWithFacets.length} papers (whole, mechanism, limitation) & ranking Goldilocks pairs...`
  );
  const wholeTexts = papersWithFacets.map((p) => `${p.title}. ${p.abstract.slice(0, 800)}`);
  const mechTexts = papersWithFacets.map((p) => p.facets?.mechanism || p.title);
  const limTexts = papersWithFacets.map((p) => p.facets?.statedLimitation || p.abstract.slice(0, 400));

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

  const pairRanking = rankCandidatePairs(papersWithFacets, vectorsByPaperId, 5);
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

      const synthRes = await callGeminiStructured<z.infer<typeof SynthesisSchema>>({
        route: "/api/pipeline/run",
        stage: `combo_synthesis_${idx + 1}`,
        tier: "flash",
        budgetState,
        systemInstruction:
          "You are a rigorous 3D graphics & vision research architect. Synthesize a concrete, falsifiable cross-paper combination where Paper A's mechanism addresses Paper B's stated limitation. NEVER claim 'novel' or 'discovery'—frame strictly as a testable candidate lead. Include verbatim mechanismQuoteA and limitationQuoteB from the provided abstracts, a <= 1 day decisive test explicitly naming dataset, metric, and baseline comparison, and numeric kill criteria. Return strict JSON.",
        prompt: `User Idea: ${params.prompt}
Constraints: Dataset=${params.constraints.datasetConstraint || "T3Bench/Objaverse/GSO"}, Compute=${params.constraints.computeConstraint || "1x A100 <= 1 day"}, MustUse=${params.constraints.mustUse || "none"}, MustAvoid=${params.constraints.mustAvoid || "none"}.

PAPER A (Mechanism Source):
ID: ${pair.paperA.id}
Title: ${pair.paperA.title}
Mechanism: ${fA.mechanism}
Mechanism Quote: "${fA.mechanismQuote}"
Abstract: ${pair.paperA.abstract.slice(0, 1200)}

PAPER B (Limitation Target):
ID: ${pair.paperB.id}
Title: ${pair.paperB.title}
Stated Limitation: ${fB.statedLimitation}
Limitation Quote: "${fB.limitationQuote}"
Dataset/Metric: ${fB.dataset} / ${fB.metric}
Abstract: ${pair.paperB.abstract.slice(0, 1200)}

Whole-paper cosine: ${pair.wholePaperCosine} (Goldilocks 0.35-0.75) | Mechanism->Limitation cosine: ${pair.mechLimSimilarity} | Citation disjoint: ${pair.citationDisjoint}`,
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
      const runAdversary = async (extraWarning = "") =>
        callGeminiStructured<z.infer<typeof AdversarySchema>>({
          route: "/api/pipeline/run",
          stage: `adversary_kill_${idx + 1}`,
          tier: "flash",
          budgetState,
          systemInstruction:
            "You are a ruthless adversarial peer reviewer trying to KILL a proposed 3D generation research combination. Look for trivial swaps, hidden prior art inside the retrieved paper pool, or untestable claims. CRITICAL RULE: Every ID in citedPaperIds MUST be copied verbatim from the RETRIEVED PAPER POOL below. Never invent or recall outside paper IDs. Return strict JSON.",
          prompt: `${extraWarning}
PROPOSED COMBINATION:
Title: ${synth.title}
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
        runNoveltyCoOccurrenceSearch(fA.mechanism, fB.statedLimitation),
      ]);

      let advRes = advInitial;
      let parsedAdv = advRes.ok && advRes.data ? AdversarySchema.safeParse(advRes.data) : null;
      let citationCheck = parsedAdv?.success
        ? validateCitedPaperIds(parsedAdv.data.citedPaperIds, retrievedPoolIds)
        : { valid: false, validIds: [], invalidIds: ["parse_failed"] };

      // Discard invalid citations and rerun once with explicit correction warning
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

      const rubric = evaluateRubricAndGates({
        mechanismQuoteA: synth.mechanismQuoteA || fA.mechanismQuote,
        limitationQuoteB: synth.limitationQuoteB || fB.limitationQuote,
        wholePaperCosine: pair.wholePaperCosine,
        mechLimSimilarity: pair.mechLimSimilarity,
        citationDisjoint: pair.citationDisjoint,
        subCommunityDisjoint: pair.subCommunityDisjoint,
        cheapestDecisiveTest: synth.cheapestDecisiveTest,
        predictedUpside: synth.predictedUpside,
        killCriteria: synth.killCriteria,
        datasetMentioned: fB.dataset,
        metricMentioned: fB.metric,
        adversary,
        coOccurrenceHits: noveltySearch.coOccurrenceHits,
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
        title: sanitizeNoveltyLanguage(synth.title),
        paperAId: pair.paperA.id,
        paperATitle: pair.paperA.title,
        paperAUrl: pair.paperA.url,
        paperBId: pair.paperB.id,
        paperBTitle: pair.paperB.title,
        paperBUrl: pair.paperB.url,
        hypothesis: sanitizeNoveltyLanguage(synth.hypothesis),
        whyAuthorsMissedIt: sanitizeNoveltyLanguage(synth.whyAuthorsMissedIt),
        predictedUpside: sanitizeNoveltyLanguage(synth.predictedUpside),
        cheapestDecisiveTest: sanitizeNoveltyLanguage(synth.cheapestDecisiveTest),
        experimentSkeleton: sanitizeNoveltyLanguage(synth.experimentSkeleton),
        killCriteria: sanitizeNoveltyLanguage(synth.killCriteria),
        mechanismQuoteA: synth.mechanismQuoteA || fA.mechanismQuote,
        limitationQuoteB: synth.limitationQuoteB || fB.limitationQuote,
        wholePaperCosine: pair.wholePaperCosine,
        mechLimSimilarity: pair.mechLimSimilarity,
        citationDisjoint: pair.citationDisjoint,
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
    prompt: params.prompt,
    presetKey: params.presetKey,
    constraints: params.constraints,
    expandedQueries,
    sourceStatus: retrieval.sourceStatus,
    funnel: {
      queriesExpanded: expandedQueries.length,
      papersRetrieved: retrieval.rawCount,
      papersAfterDedupe: retrieval.papers.length,
      facetsExtracted: papersWithFacets.length,
      facetsDropped: droppedCount,
      candidatePairsEvaluated: pairRanking.allEvaluatedCount,
      goldilocksPairs: pairRanking.goldilocksCount,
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
