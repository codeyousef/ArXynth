import { getDomainConfig, inferPaperDomain, type AiDomainId } from "../domains";
import type {
  NoveltySearchRecord,
  PaperRecord,
  SourceHealthEntry,
  SourceStatusSummary,
} from "../types";
import { sanitizeFirestoreId } from "./firestoreRepo";

// Enforce arXiv polite rate limit: 1 request per 3 seconds globally across server requests
let lastArxivRequestMs = 0;
let arxivQueueTail: Promise<void> = Promise.resolve();

const ALL_AI_ARXIV_CATEGORIES = [
  "cs.AI",
  "cs.LG",
  "cs.CL",
  "cs.CV",
  "cs.GR",
  "cs.SD",
  "eess.AS",
  "cs.RO",
  "cs.DC",
];

async function enqueueArxivFetch(url: string): Promise<Response> {
  const run = async (): Promise<Response> => {
    const now = Date.now();
    const waitMs = Math.max(0, 3100 - (now - lastArxivRequestMs));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastArxivRequestMs = Date.now();
    return fetch(url, {
      headers: { "User-Agent": "ArXynth/2.0 (AI-Cross-Paper-Research-Combiner)" },
      signal: AbortSignal.timeout(15000),
    });
  };

  const resultPromise = arxivQueueTail.then(run, run);
  arxivQueueTail = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractCodeUrl(text: string): string | undefined {
  const match = text.match(
    /https?:\/\/(?:github\.com|gitlab\.com|huggingface\.co)\/[a-zA-Z0-9_.\-/]+/i
  );
  if (!match) return undefined;
  return match[0].replace(/[.,;)\]]+$/, "");
}

function normalizeDoi(doi?: string | null): string | undefined {
  if (!doi) return undefined;
  const cleaned = doi
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .toLowerCase();
  return cleaned.length >= 5 ? cleaned : undefined;
}

export function parseArxivAtomXml(xml: string, fallbackDomain?: AiDomainId): PaperRecord[] {
  const entries = xml.split("<entry>").slice(1);
  const now = new Date().toISOString();
  const results: PaperRecord[] = [];

  for (const entry of entries) {
    const rawId = (entry.match(/<id>([^<]+)<\/id>/) || [])[1]?.trim() || "";
    const absMatch = rawId.match(/\/abs\/([^?\s]+)/);
    const versionedId = absMatch ? absMatch[1] : rawId;
    const baseArxivId = versionedId.replace(/v\d+$/, "");
    const titleRaw = (entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
    const summaryRaw = (entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || "";
    const publishedRaw = (entry.match(/<published>([^<]+)<\/published>/) || [])[1] || "";
    const doiRaw = (entry.match(/<arxiv:doi[^>]*>([^<]+)<\/arxiv:doi>/) || [])[1] || "";

    const authors: string[] = [];
    const authorRegex = /<author>[\s\S]*?<name>([^<]+)<\/name>[\s\S]*?<\/author>/g;
    let authorMatch: RegExpExecArray | null;
    while ((authorMatch = authorRegex.exec(entry)) !== null) {
      authors.push(decodeXmlEntities(authorMatch[1]));
    }

    const categories: string[] = [];
    const catRegex = /<category[^>]*term="([^"]+)"/g;
    let catMatch: RegExpExecArray | null;
    while ((catMatch = catRegex.exec(entry)) !== null) {
      if (!categories.includes(catMatch[1])) categories.push(catMatch[1]);
    }

    const title = decodeXmlEntities(titleRaw);
    const abstract = decodeXmlEntities(summaryRaw);
    if (!title || abstract.length < 20) continue;

    const canonicalId = sanitizeFirestoreId(`arxiv_${baseArxivId || title.slice(0, 30)}`);
    const codeUrl = extractCodeUrl(abstract);
    const inferredDomain = inferPaperDomain({
      title,
      abstract,
      categories,
      domain: undefined,
    });

    results.push({
      id: canonicalId,
      arxivId: baseArxivId || undefined,
      doi: normalizeDoi(doiRaw),
      domain: inferredDomain || fallbackDomain,
      title,
      abstract,
      authors: authors.slice(0, 20),
      publishedDate: publishedRaw ? publishedRaw.slice(0, 10) : "2026-01-01",
      source: "arxiv",
      url: baseArxivId ? `https://arxiv.org/abs/${baseArxivId}` : "https://arxiv.org",
      categories: categories.slice(0, 10),
      citationCount: 0,
      references: [],
      codeUrl,
      cachedAt: now,
    });
  }

  return results;
}

const ARXIV_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "without", "using", "via", "into", "over",
  "under", "per", "one", "day", "fast", "cleaner", "better", "real", "time", "zero",
  "shot", "pretraining", "training", "optimization", "methods", "approach", "model",
  "quality", "loss", "same", "cheaper", "faster", "reliable", "editable",
]);

function buildArxivSearchQuery(
  terms: string[],
  categories: string[],
  useOrForExtras = false
): string {
  const catList = categories.length > 0 ? categories : ALL_AI_ARXIV_CATEGORIES;
  const catClause = `(${catList.map((c) => `cat:${encodeURIComponent(c)}`).join("+OR+")})`;

  if (terms.length === 0) return `${catClause}+AND+all:learning`;
  if (!useOrForExtras) {
    const core = terms
      .slice(0, 3)
      .map((t) => `all:${encodeURIComponent(t)}`)
      .join("+AND+");
    return `${catClause}+AND+(${core})`;
  }
  const anchor = terms[0];
  const rest = terms.slice(1, 4);
  if (rest.length === 0) {
    return `${catClause}+AND+all:${encodeURIComponent(anchor)}`;
  }
  const orClause = rest.map((t) => `all:${encodeURIComponent(t)}`).join("+OR+");
  return `${catClause}+AND+all:${encodeURIComponent(anchor)}+AND+(${orClause})`;
}

export async function searchArxiv(
  queryText: string,
  maxResults = 25,
  sortBy: "relevance" | "submittedDate" = "relevance",
  categories?: string[],
  fallbackDomain?: AiDomainId
): Promise<{ papers: PaperRecord[]; status: "ok" | "error"; note: string }> {
  try {
    const rawTerms = queryText
      .replace(/[^\w\s-]/g, " ")
      .replace(/-/g, " ")
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 2);

    const filtered = rawTerms.filter((w) => !ARXIV_STOPWORDS.has(w.toLowerCase()));
    const terms = (filtered.length >= 2 ? filtered : rawTerms).slice(0, 5);
    if (terms.length === 0) {
      return { papers: [], status: "ok", note: "Empty query skipped." };
    }

    const effectiveCats = categories && categories.length > 0 ? categories : ALL_AI_ARXIV_CATEGORIES;

    const runQuery = async (searchQuery: string) => {
      const url = `https://export.arxiv.org/api/query?search_query=${searchQuery}&start=0&max_results=${Math.min(
        35,
        maxResults
      )}&sortBy=${sortBy}&sortOrder=descending`;
      const res = await enqueueArxivFetch(url);
      if (!res.ok) {
        return { papers: [] as PaperRecord[], ok: false, httpStatus: res.status };
      }
      const xml = await res.text();
      return { papers: parseArxivAtomXml(xml, fallbackDomain), ok: true, httpStatus: res.status };
    };

    const primary = await runQuery(buildArxivSearchQuery(terms, effectiveCats, false));
    if (!primary.ok) {
      return {
        papers: [],
        status: "error",
        note: `arXiv HTTP ${primary.httpStatus}`,
      };
    }

    if (primary.papers.length >= 4) {
      return {
        papers: primary.papers,
        status: "ok",
        note: `Retrieved ${primary.papers.length} papers from arXiv.`,
      };
    }

    const broadened = await runQuery(buildArxivSearchQuery(terms, effectiveCats, true));
    const combined =
      primary.papers.length >= broadened.papers.length ? primary.papers : broadened.papers;
    return {
      papers: combined,
      status: "ok",
      note: `Retrieved ${combined.length} papers from arXiv.`,
    };
  } catch (err) {
    return {
      papers: [],
      status: "error",
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

async function searchSemanticScholar(
  queryText: string,
  limitCount = 15,
  domain?: AiDomainId
): Promise<{ papers: PaperRecord[]; status: SourceHealthEntry["status"]; note: string }> {
  const apiKey = process.env.SEMANTIC_SCHOLAR_API_KEY?.trim();
  const headers: Record<string, string> = {
    "User-Agent": "ArXynth/2.0",
  };
  if (apiKey) headers["x-api-key"] = apiKey;

  const domainCfg = getDomainConfig(domain);

  try {
    const fieldsOfStudy = domainCfg.semanticScholarFields.join(",");
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
      queryText
    )}&limit=${limitCount}&fieldsOfStudy=${encodeURIComponent(
      fieldsOfStudy
    )}&fields=paperId,externalIds,title,abstract,authors,publicationDate,url,citationCount,openAccessPdf,references.externalIds`;

    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    if (res.status === 429) {
      return {
        papers: [],
        status: "rate_limited_429",
        note: apiKey
          ? "Semantic Scholar returned 429 rate limit; fell back to arXiv/OpenAlex."
          : "Semantic Scholar returned 429 (unauthenticated limit); fell back to arXiv/OpenAlex.",
      };
    }
    if (!res.ok) {
      return {
        papers: [],
        status: "error",
        note: `Semantic Scholar HTTP ${res.status}; fell back to arXiv/OpenAlex.`,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{
        paperId?: string;
        externalIds?: { ArXiv?: string; DOI?: string };
        title?: string;
        abstract?: string;
        authors?: Array<{ name?: string }>;
        publicationDate?: string;
        url?: string;
        citationCount?: number;
        openAccessPdf?: { status?: string; license?: string };
        references?: Array<{ externalIds?: { ArXiv?: string } }>;
      }>;
    };

    const now = new Date().toISOString();
    const papers: PaperRecord[] = [];
    for (const item of json.data ?? []) {
      if (!item.title || !item.abstract || item.abstract.length < 30) continue;
      const arxivId = item.externalIds?.ArXiv?.replace(/v\d+$/, "");
      const doi = normalizeDoi(item.externalIds?.DOI);
      const id = sanitizeFirestoreId(
        arxivId ? `arxiv_${arxivId}` : `s2_${item.paperId || item.title.slice(0, 24)}`
      );
      const refs = (item.references ?? [])
        .map((r) => r.externalIds?.ArXiv)
        .filter((r): r is string => Boolean(r))
        .slice(0, 50);

      const title = item.title.trim();
      const abstract = item.abstract.trim();

      papers.push({
        id,
        arxivId,
        doi,
        s2PaperId: item.paperId,
        domain: inferPaperDomain({ title, abstract, categories: domainCfg.arxivCategories }),
        title,
        abstract,
        authors: (item.authors ?? []).map((a) => a.name || "Unknown").slice(0, 20),
        publishedDate: (item.publicationDate || "2026-01-01").slice(0, 10),
        source: "semantic_scholar",
        url: arxivId ? `https://arxiv.org/abs/${arxivId}` : item.url || "https://www.semanticscholar.org",
        categories: domainCfg.arxivCategories.slice(0, 3),
        citationCount: item.citationCount ?? 0,
        references: refs,
        codeUrl: extractCodeUrl(abstract),
        license: item.openAccessPdf?.license || undefined,
        cachedAt: now,
      });
    }

    return {
      papers,
      status: "ok",
      note: `Retrieved ${papers.length} papers from Semantic Scholar.`,
    };
  } catch (err) {
    return {
      papers: [],
      status: "error",
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

function reconstructOpenAlexAbstract(inverted: Record<string, number[]> | undefined): string {
  if (!inverted) return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(inverted)) {
    for (const pos of positions) {
      words[pos] = word;
    }
  }
  return words.filter(Boolean).join(" ").trim();
}

async function searchOpenAlex(
  queryText: string,
  perPage = 20,
  domain?: AiDomainId
): Promise<{ papers: PaperRecord[]; status: SourceHealthEntry["status"]; note: string }> {
  const apiKey = process.env.OPENALEX_API_KEY?.trim();
  const mailto = process.env.OPENALEX_MAILTO?.trim();
  const domainCfg = getDomainConfig(domain);

  try {
    const params = new URLSearchParams({
      search: queryText,
      "per-page": String(perPage),
      filter: "has_abstract:true",
    });
    if (mailto) params.set("mailto", mailto);
    if (apiKey) params.set("api_key", apiKey);

    const url = `https://api.openalex.org/works?${params.toString()}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "ArXynth/2.0" },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status === 429) {
      return {
        papers: [],
        status: "rate_limited_429",
        note: "OpenAlex returned 429 rate limit; fell back to arXiv.",
      };
    }
    if (!res.ok) {
      return {
        papers: [],
        status: "error",
        note: `OpenAlex HTTP ${res.status}; fell back to arXiv.`,
      };
    }

    const json = (await res.json()) as {
      results?: Array<{
        id?: string;
        doi?: string;
        title?: string;
        publication_date?: string;
        cited_by_count?: number;
        abstract_inverted_index?: Record<string, number[]>;
        authorships?: Array<{ author?: { display_name?: string } }>;
        primary_location?: { landing_page_url?: string; license?: string };
        ids?: { openalex?: string; doi?: string };
        referenced_works?: string[];
      }>;
    };

    const now = new Date().toISOString();
    const papers: PaperRecord[] = [];
    for (const work of json.results ?? []) {
      const abstract = reconstructOpenAlexAbstract(work.abstract_inverted_index);
      if (!work.title || abstract.length < 30) continue;
      const shortId = (work.id || "").split("/").pop() || work.title.slice(0, 20);
      const doi = normalizeDoi(work.doi || work.ids?.doi);
      const landingUrl = work.primary_location?.landing_page_url || work.id || "https://openalex.org";
      const arxivMatch = landingUrl.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/i);
      const arxivId = arxivMatch ? arxivMatch[1] : undefined;
      const title = work.title.trim();

      papers.push({
        id: sanitizeFirestoreId(arxivId ? `arxiv_${arxivId}` : `oa_${shortId}`),
        arxivId,
        doi,
        openAlexId: shortId,
        domain: inferPaperDomain({ title, abstract, categories: domainCfg.arxivCategories }),
        title,
        abstract,
        authors: (work.authorships ?? [])
          .map((a) => a.author?.display_name || "Unknown")
          .slice(0, 20),
        publishedDate: (work.publication_date || "2026-01-01").slice(0, 10),
        source: "openalex",
        url: arxivId ? `https://arxiv.org/abs/${arxivId}` : landingUrl,
        categories: domainCfg.arxivCategories.slice(0, 3),
        citationCount: work.cited_by_count ?? 0,
        references: (work.referenced_works ?? []).slice(0, 50),
        codeUrl: extractCodeUrl(abstract),
        license: work.primary_location?.license || undefined,
        cachedAt: now,
      });
    }

    return {
      papers,
      status: "ok",
      note: `Retrieved ${papers.length} papers from OpenAlex.`,
    };
  } catch (err) {
    return {
      papers: [],
      status: "error",
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

export function normalizeTitleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 90);
}

/**
 * Pure multi-ID deduplication (DOI -> arXiv ID -> Semantic Scholar ID -> normalized title)
 * and domain-aware ranking (domain keyword fit + recency + citations + code availability).
 */
export function dedupeAndRankPapers(
  papers: PaperRecord[],
  domain?: AiDomainId,
  maxKeep = 65
): PaperRecord[] {
  const byDoi = new Map<string, PaperRecord>();
  const byArxiv = new Map<string, PaperRecord>();
  const byS2 = new Map<string, PaperRecord>();
  const byTitle = new Map<string, PaperRecord>();
  const uniqueList: PaperRecord[] = [];

  for (const p of papers) {
    const doiKey = normalizeDoi(p.doi);
    const arxivKey = p.arxivId?.replace(/v\d+$/, "").toLowerCase();
    const s2Key = p.s2PaperId?.toLowerCase();
    const titleKey = normalizeTitleKey(p.title);

    const existing =
      (doiKey ? byDoi.get(doiKey) : undefined) ||
      (arxivKey ? byArxiv.get(arxivKey) : undefined) ||
      (s2Key ? byS2.get(s2Key) : undefined) ||
      byTitle.get(titleKey);

    if (existing) {
      if (p.references.length > existing.references.length) existing.references = p.references;
      if (p.citationCount > existing.citationCount) existing.citationCount = p.citationCount;
      if (!existing.doi && doiKey) {
        existing.doi = doiKey;
        byDoi.set(doiKey, existing);
      }
      if (!existing.arxivId && p.arxivId) {
        existing.arxivId = p.arxivId;
        if (arxivKey) byArxiv.set(arxivKey, existing);
      }
      if (!existing.s2PaperId && p.s2PaperId) {
        existing.s2PaperId = p.s2PaperId;
        if (s2Key) byS2.set(s2Key, existing);
      }
      if (!existing.openAlexId && p.openAlexId) existing.openAlexId = p.openAlexId;
      if (!existing.codeUrl && p.codeUrl) existing.codeUrl = p.codeUrl;
      if (!existing.license && p.license) existing.license = p.license;
      if (p.abstract.length > existing.abstract.length) existing.abstract = p.abstract;
      continue;
    }

    const cloned: PaperRecord = {
      ...p,
      doi: doiKey,
      codeUrl: p.codeUrl || extractCodeUrl(p.abstract),
      domain: p.domain || inferPaperDomain(p),
    };

    uniqueList.push(cloned);
    if (doiKey) byDoi.set(doiKey, cloned);
    if (arxivKey) byArxiv.set(arxivKey, cloned);
    if (s2Key) byS2.set(s2Key, cloned);
    if (titleKey) byTitle.set(titleKey, cloned);
  }

  const domainCfg = getDomainConfig(domain);

  uniqueList.sort((a, b) => {
    const scorePaper = (p: PaperRecord) => {
      const hay = `${p.title} ${p.abstract}`;
      let keywordHits = 0;
      for (const rx of domainCfg.detectionKeywords) {
        const matches = hay.match(new RegExp(rx.source, "gi"));
        keywordHits += matches ? Math.min(6, matches.length) : 0;
      }
      const year = parseInt((p.publishedDate || "2023").slice(0, 4), 10) || 2023;
      const recency = Math.max(0, year - 2020) * 1.4;
      const citationScore = Math.min(4.5, Math.log10((p.citationCount || 0) + 1) * 1.3);
      const codeBonus = p.codeUrl || /\b(github\.com|code is available|open-source|official implementation)\b/i.test(p.abstract) ? 2.2 : 0;
      const abstractBonus = p.abstract.length >= 400 ? 1.0 : 0;
      return keywordHits * 1.3 + recency + citationScore + codeBonus + abstractBonus;
    };
    return scorePaper(b) - scorePaper(a);
  });

  return uniqueList.slice(0, maxKeep);
}

/**
 * Multi-source retrieval across arXiv (strict 1 req/3s queue), Semantic Scholar, and OpenAlex.
 * Deduplicates by DOI / arXiv ID / S2 ID / title, ranks by domain fit + recency + citations + code,
 * targeting 40-80 papers per domain with optional cross-domain bridge retrieval.
 */
export async function retrieveMultiSourcePapers(
  queries: string[],
  options?: {
    domain?: AiDomainId;
    allowCrossDomain?: boolean;
  }
): Promise<{
  papers: PaperRecord[];
  rawCount: number;
  sourceStatus: SourceStatusSummary;
}> {
  const domain = options?.domain ?? "llms";
  const allowCrossDomain = options?.allowCrossDomain ?? true;
  const domainCfg = getDomainConfig(domain);
  const effectiveQueries = queries.slice(0, 6);
  const allPapers: PaperRecord[] = [];

  // 1. arXiv primary retrieval (sequentially spaced >= 3s via queue)
  // First 2 queries use target domain categories; 3rd query uses broad AI categories if cross-domain is enabled
  let arxivCount = 0;
  let arxivStatus: SourceHealthEntry["status"] = "ok";
  let arxivNote = "";

  const arxivQueries = effectiveQueries.slice(0, 3);
  for (let i = 0; i < arxivQueries.length; i++) {
    const q = arxivQueries[i];
    const cats =
      allowCrossDomain && i === arxivQueries.length - 1
        ? ALL_AI_ARXIV_CATEGORIES
        : domainCfg.arxivCategories;
    const res = await searchArxiv(q, 25, "relevance", cats, domain);
    if (res.status === "ok") {
      allPapers.push(...res.papers);
      arxivCount += res.papers.length;
    } else {
      arxivStatus = "error";
      arxivNote = res.note;
    }
  }
  if (arxivCount > 0) {
    arxivStatus = "ok";
    arxivNote = `${arxivCount} records via arXiv API (1 req/3s polite queue, ${domainCfg.shortLabel}${allowCrossDomain ? " + cross-domain" : ""}).`;
  }

  // 2. Semantic Scholar & OpenAlex enrichment across lead + secondary/bridge queries (graceful 429 fallback)
  const leadQuery = effectiveQueries[0] || domainCfg.queryTemplates[0];
  const secondaryQuery =
    effectiveQueries[1] ||
    (allowCrossDomain ? domainCfg.crossDomainBridgeQueries[0] : domainCfg.queryTemplates[1]) ||
    leadQuery;

  const [s2Res, oaRes1, oaRes2] = await Promise.all([
    searchSemanticScholar(leadQuery, 20, domain),
    searchOpenAlex(leadQuery, 20, domain),
    secondaryQuery !== leadQuery
      ? searchOpenAlex(secondaryQuery, 15, domain)
      : Promise.resolve({ papers: [] as PaperRecord[], status: "ok" as const, note: "" }),
  ]);

  if (s2Res.status === "ok") allPapers.push(...s2Res.papers);
  if (oaRes1.status === "ok") allPapers.push(...oaRes1.papers);
  if (oaRes2.status === "ok") allPapers.push(...oaRes2.papers);

  const oaCount = oaRes1.papers.length + oaRes2.papers.length;
  const oaStatus: SourceHealthEntry["status"] =
    oaRes1.status === "ok" || oaRes2.status === "ok" ? "ok" : oaRes1.status;
  const oaNote =
    oaCount > 0
      ? `Retrieved ${oaCount} papers from OpenAlex across ${secondaryQuery !== leadQuery ? 2 : 1} query(s).`
      : oaRes1.note;

  const kept = dedupeAndRankPapers(allPapers, domain, 65);
  const degradedToArxivOnly = s2Res.status !== "ok" && oaStatus !== "ok";

  return {
    papers: kept,
    rawCount: allPapers.length,
    sourceStatus: {
      arxiv: {
        source: "arxiv",
        status: arxivStatus,
        count: arxivCount,
        note: arxivNote || "arXiv API queried.",
      },
      semanticScholar: {
        source: "semantic_scholar",
        status: s2Res.status,
        count: s2Res.papers.length,
        note: s2Res.note,
      },
      openAlex: {
        source: "openalex",
        status: oaStatus,
        count: oaCount,
        note: oaNote,
      },
      degradedToArxivOnly,
    },
  };
}

/**
 * Co-occurrence novelty fingerprint search across arXiv (domain-aware categories).
 */
export async function runNoveltyCoOccurrenceSearch(
  termA: string,
  termB: string,
  domain?: AiDomainId
): Promise<{
  searchesRun: NoveltySearchRecord[];
  coOccurrenceHits: number;
  matchedPapers: PaperRecord[];
}> {
  const cleanA = termA.replace(/[^\w\s-]/g, " ").trim().split(/\s+/).slice(0, 3).join(" ");
  const cleanB = termB.replace(/[^\w\s-]/g, " ").trim().split(/\s+/).slice(0, 3).join(" ");
  const combinedQuery = `${cleanA} ${cleanB}`.trim();
  const domainCats = domain ? getDomainConfig(domain).arxivCategories : ALL_AI_ARXIV_CATEGORIES;

  const arxivRes = await searchArxiv(combinedQuery, 5, "relevance", domainCats, domain);
  const searchesRun: NoveltySearchRecord[] = [
    {
      query: combinedQuery,
      source: "arxiv",
      hitCount: arxivRes.papers.length,
      status: arxivRes.status === "ok" ? "ok" : "error",
    },
  ];

  const keyA = cleanA.toLowerCase().split(/\s+/).filter((w) => w.length > 3)[0] || "";
  const keyB = cleanB.toLowerCase().split(/\s+/).filter((w) => w.length > 3)[0] || "";

  const trueCoHits = arxivRes.papers.filter((p) => {
    const hay = `${p.title} ${p.abstract}`.toLowerCase();
    return (!keyA || hay.includes(keyA)) && (!keyB || hay.includes(keyB));
  });

  return {
    searchesRun,
    coOccurrenceHits: trueCoHits.length,
    matchedPapers: trueCoHits.slice(0, 3),
  };
}

export async function checkArxivHealth(): Promise<boolean> {
  try {
    const res = await fetch(
      "https://export.arxiv.org/api/query?search_query=id:2308.04079&max_results=1",
      { signal: AbortSignal.timeout(8000) }
    );
    return res.ok;
  } catch {
    return false;
  }
}
