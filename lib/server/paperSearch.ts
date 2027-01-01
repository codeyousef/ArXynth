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

async function enqueueArxivFetch(url: string): Promise<Response> {
  const run = async (): Promise<Response> => {
    const now = Date.now();
    const waitMs = Math.max(0, 3100 - (now - lastArxivRequestMs));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastArxivRequestMs = Date.now();
    return fetch(url, {
      headers: { "User-Agent": "ResearchCombiner/1.0 (3D-Generation-Discovery-Tool)" },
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

export function parseArxivAtomXml(xml: string): PaperRecord[] {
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
    results.push({
      id: canonicalId,
      arxivId: baseArxivId || undefined,
      title,
      abstract,
      authors: authors.slice(0, 20),
      publishedDate: publishedRaw ? publishedRaw.slice(0, 10) : "2026-01-01",
      source: "arxiv",
      url: baseArxivId ? `https://arxiv.org/abs/${baseArxivId}` : "https://arxiv.org",
      categories: categories.slice(0, 10),
      citationCount: 0,
      references: [],
      cachedAt: now,
    });
  }

  return results;
}

const ARXIV_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "without", "using", "via", "into", "over",
  "under", "per", "one", "day", "fast", "cleaner", "better", "real", "time", "zero",
  "shot", "pretraining", "training", "optimization", "methods", "approach", "model",
]);

function buildArxivSearchQuery(terms: string[], useOrForExtras = false): string {
  if (terms.length === 0) return "(cat:cs.CV+OR+cat:cs.GR)+AND+all:3D";
  if (!useOrForExtras) {
    const core = terms.slice(0, 3).map((t) => `all:${encodeURIComponent(t)}`).join("+AND+");
    return `(cat:cs.CV+OR+cat:cs.GR+OR+cat:cs.LG)+AND+(${core})`;
  }
  const anchor = terms.find((t) => t.toLowerCase() === "3d") || terms[0];
  const rest = terms.filter((t) => t !== anchor).slice(0, 3);
  if (rest.length === 0) {
    return `(cat:cs.CV+OR+cat:cs.GR+OR+cat:cs.LG)+AND+all:${encodeURIComponent(anchor)}`;
  }
  const orClause = rest.map((t) => `all:${encodeURIComponent(t)}`).join("+OR+");
  return `(cat:cs.CV+OR+cat:cs.GR+OR+cat:cs.LG)+AND+all:${encodeURIComponent(anchor)}+AND+(${orClause})`;
}

export async function searchArxiv(
  queryText: string,
  maxResults = 20,
  sortBy: "relevance" | "submittedDate" = "relevance"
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

    const runQuery = async (searchQuery: string) => {
      const url = `https://export.arxiv.org/api/query?search_query=${searchQuery}&start=0&max_results=${Math.min(
        30,
        maxResults
      )}&sortBy=${sortBy}&sortOrder=descending`;
      const res = await enqueueArxivFetch(url);
      if (!res.ok) {
        return { papers: [] as PaperRecord[], ok: false, httpStatus: res.status };
      }
      const xml = await res.text();
      return { papers: parseArxivAtomXml(xml), ok: true, httpStatus: res.status };
    };

    const primary = await runQuery(buildArxivSearchQuery(terms, false));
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

    // Broaden gracefully when a multi-term AND query is too restrictive
    const broadened = await runQuery(buildArxivSearchQuery(terms, true));
    const combined = primary.papers.length >= broadened.papers.length ? primary.papers : broadened.papers;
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
  limitCount = 15
): Promise<{ papers: PaperRecord[]; status: SourceHealthEntry["status"]; note: string }> {
  const apiKey = process.env.SEMANTIC_SCHOLAR_API_KEY?.trim();
  const headers: Record<string, string> = {
    "User-Agent": "ResearchCombiner/1.0",
  };
  if (apiKey) headers["x-api-key"] = apiKey;

  try {
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
      queryText
    )}&limit=${limitCount}&fields=paperId,externalIds,title,abstract,authors,publicationDate,url,citationCount,references.externalIds`;

    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    if (res.status === 429) {
      return {
        papers: [],
        status: "rate_limited_429",
        note: apiKey
          ? "Semantic Scholar returned 429 rate limit; fell back to arXiv."
          : "Semantic Scholar returned 429 (no SEMANTIC_SCHOLAR_API_KEY); fell back to arXiv.",
      };
    }
    if (!res.ok) {
      return {
        papers: [],
        status: "error",
        note: `Semantic Scholar HTTP ${res.status}; fell back to arXiv.`,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{
        paperId?: string;
        externalIds?: { ArXiv?: string };
        title?: string;
        abstract?: string;
        authors?: Array<{ name?: string }>;
        publicationDate?: string;
        url?: string;
        citationCount?: number;
        references?: Array<{ externalIds?: { ArXiv?: string } }>;
      }>;
    };

    const now = new Date().toISOString();
    const papers: PaperRecord[] = [];
    for (const item of json.data ?? []) {
      if (!item.title || !item.abstract || item.abstract.length < 30) continue;
      const arxivId = item.externalIds?.ArXiv?.replace(/v\d+$/, "");
      const id = sanitizeFirestoreId(arxivId ? `arxiv_${arxivId}` : `s2_${item.paperId || item.title.slice(0, 24)}`);
      const refs = (item.references ?? [])
        .map((r) => r.externalIds?.ArXiv)
        .filter((r): r is string => Boolean(r))
        .slice(0, 50);

      papers.push({
        id,
        arxivId,
        title: item.title.trim(),
        abstract: item.abstract.trim(),
        authors: (item.authors ?? []).map((a) => a.name || "Unknown").slice(0, 20),
        publishedDate: (item.publicationDate || "2026-01-01").slice(0, 10),
        source: "semantic_scholar",
        url: arxivId ? `https://arxiv.org/abs/${arxivId}` : item.url || "https://www.semanticscholar.org",
        categories: ["cs.CV"],
        citationCount: item.citationCount ?? 0,
        references: refs,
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
  perPage = 15
): Promise<{ papers: PaperRecord[]; status: SourceHealthEntry["status"]; note: string }> {
  const apiKey = process.env.OPENALEX_API_KEY?.trim();
  const mailto = process.env.OPENALEX_MAILTO?.trim();

  try {
    const params = new URLSearchParams({
      search: queryText,
      "per-page": String(perPage),
    });
    if (mailto) params.set("mailto", mailto);
    if (apiKey) params.set("api_key", apiKey);

    const url = `https://api.openalex.org/works?${params.toString()}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "ResearchCombiner/1.0" },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status === 429) {
      return {
        papers: [],
        status: "rate_limited_429",
        note: "OpenAlex returned 429 (configure OPENALEX_API_KEY or OPENALEX_MAILTO); fell back to arXiv.",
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
        title?: string;
        publication_date?: string;
        cited_by_count?: number;
        abstract_inverted_index?: Record<string, number[]>;
        authorships?: Array<{ author?: { display_name?: string } }>;
        primary_location?: { landing_page_url?: string };
        referenced_works?: string[];
      }>;
    };

    const now = new Date().toISOString();
    const papers: PaperRecord[] = [];
    for (const work of json.results ?? []) {
      const abstract = reconstructOpenAlexAbstract(work.abstract_inverted_index);
      if (!work.title || abstract.length < 30) continue;
      const shortId = (work.id || "").split("/").pop() || work.title.slice(0, 20);
      papers.push({
        id: sanitizeFirestoreId(`oa_${shortId}`),
        title: work.title.trim(),
        abstract,
        authors: (work.authorships ?? [])
          .map((a) => a.author?.display_name || "Unknown")
          .slice(0, 20),
        publishedDate: (work.publication_date || "2026-01-01").slice(0, 10),
        source: "openalex",
        url: work.primary_location?.landing_page_url || work.id || "https://openalex.org",
        categories: ["cs.CV"],
        citationCount: work.cited_by_count ?? 0,
        references: (work.referenced_works ?? []).slice(0, 50),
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

function normalizeTitleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 90);
}

/**
 * Multi-source retrieval across arXiv (strict 1 req/3s queue), Semantic Scholar, and OpenAlex.
 * Deduplicates by arXiv ID and normalized title, ranks for 3D relevance + recency, keeps 40-80 papers.
 */
export async function retrieveMultiSourcePapers(queries: string[]): Promise<{
  papers: PaperRecord[];
  rawCount: number;
  sourceStatus: SourceStatusSummary;
}> {
  const effectiveQueries = queries.slice(0, 5);
  const allPapers: PaperRecord[] = [];

  // 1. arXiv primary retrieval (sequentially spaced >= 3s via queue)
  let arxivCount = 0;
  let arxivStatus: SourceHealthEntry["status"] = "ok";
  let arxivNote = "";
  for (const q of effectiveQueries.slice(0, 3)) {
    const res = await searchArxiv(q, 25, "relevance");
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
    arxivNote = `${arxivCount} records via arXiv API (1 req/3s polite queue, abstract-first).`;
  }

  // 2. Semantic Scholar & OpenAlex enrichment on lead query (graceful 429 fallback)
  const leadQuery = effectiveQueries[0] || "3D generation mesh gaussian splatting";
  const [s2Res, oaRes] = await Promise.all([
    searchSemanticScholar(leadQuery, 15),
    searchOpenAlex(leadQuery, 15),
  ]);

  if (s2Res.status === "ok") allPapers.push(...s2Res.papers);
  if (oaRes.status === "ok") allPapers.push(...oaRes.papers);

  // Deduplicate by arXiv ID then normalized title, preserving richer metadata (references/citations)
  const byArxiv = new Map<string, PaperRecord>();
  const byTitle = new Map<string, PaperRecord>();

  for (const p of allPapers) {
    const titleKey = normalizeTitleKey(p.title);
    const existing = (p.arxivId ? byArxiv.get(p.arxivId) : undefined) || byTitle.get(titleKey);
    if (existing) {
      if (p.references.length > existing.references.length) existing.references = p.references;
      if (p.citationCount > existing.citationCount) existing.citationCount = p.citationCount;
      continue;
    }
    if (p.arxivId) byArxiv.set(p.arxivId, p);
    byTitle.set(titleKey, p);
  }

  const deduped = Array.from(byTitle.values());

  // Rank by 3D domain keyword hit + recency + abstract richness, keep 40-80 cap
  const domainRegex =
    /(3d|mesh|gaussian|splat|nerf|radiance|text-to-3d|image-to-3d|pbr|texture|relight|diffusion|voxel|sdf|triplane|point cloud)/gi;

  deduped.sort((a, b) => {
    const scorePaper = (p: PaperRecord) => {
      const hits = (`${p.title} ${p.abstract}`).match(domainRegex)?.length ?? 0;
      const year = parseInt((p.publishedDate || "2023").slice(0, 4), 10) || 2023;
      const recency = Math.max(0, year - 2021) * 1.5;
      return hits + recency + Math.min(3, Math.log10((p.citationCount || 0) + 1));
    };
    return scorePaper(b) - scorePaper(a);
  });

  const kept = deduped.slice(0, 60);
  const degradedToArxivOnly = s2Res.status !== "ok" && oaRes.status !== "ok";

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
        status: oaRes.status,
        count: oaRes.papers.length,
        note: oaRes.note,
      },
      degradedToArxivOnly,
    },
  };
}

/**
 * Co-occurrence novelty fingerprint search across arXiv (and S2/OpenAlex if not rate-limited).
 */
export async function runNoveltyCoOccurrenceSearch(
  termA: string,
  termB: string
): Promise<{
  searchesRun: NoveltySearchRecord[];
  coOccurrenceHits: number;
  matchedPapers: PaperRecord[];
}> {
  const cleanA = termA.replace(/[^\w\s-]/g, " ").trim().split(/\s+/).slice(0, 3).join(" ");
  const cleanB = termB.replace(/[^\w\s-]/g, " ").trim().split(/\s+/).slice(0, 3).join(" ");
  const combinedQuery = `${cleanA} ${cleanB} 3D`.trim();

  const arxivRes = await searchArxiv(combinedQuery, 5, "relevance");
  const searchesRun: NoveltySearchRecord[] = [
    {
      query: combinedQuery,
      source: "arxiv",
      hitCount: arxivRes.papers.length,
      status: arxivRes.status === "ok" ? "ok" : "error",
    },
  ];

  // Filter hits that genuinely mention concepts from BOTH sides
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
