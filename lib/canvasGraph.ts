import { getDomainConfig, type AiDomainId } from "./domains";
import type { ComboRecord, IdeaRunResult, PaperRecord } from "./types";

export type CanvasNodeKind =
  | "idea"
  | "source"
  | "paper"
  | "bridge"
  | "lead"
  | "killed";

export type CanvasTone = "cyan" | "violet" | "crimson" | "slate";

export interface CanvasNode {
  id: string;
  kind: CanvasNodeKind;
  stage: 0 | 1 | 2 | 3 | 4;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  subtitle: string;
  meta: string;
  detailLabel?: string;
  detailText?: string;
  tone: CanvasTone;
  badgeText?: string;
  score?: number;
  isCrossDomain?: boolean;
  paperRole?: "mechanism" | "limitation" | "both" | "context";
  // Backing references for slide-over inspection
  comboId?: string;
  paperId?: string;
  sourceKey?: "arxiv" | "semantic_scholar" | "openalex";
}

export interface CanvasEdge {
  id: string;
  sourceId: string;
  targetId: string;
  stage: 1 | 2 | 3 | 4;
  tone: CanvasTone;
  isCrossDomain?: boolean;
  isKilledPath?: boolean;
  label?: string;
}

export interface CanvasGraphData {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  width: number;
  height: number;
  paperLookup: Record<
    string,
    {
      id: string;
      title: string;
      url?: string;
      publishedDate?: string;
      domain: AiDomainId;
      abstract?: string;
      authors?: string[];
      mechanismQuote?: string;
      limitationQuote?: string;
      connectedComboIds: string[];
    }
  >;
  comboLookup: Record<string, ComboRecord>;
}

export type ActiveCircuitMode = "dormant" | "live" | "replay" | "focus";

export interface ActiveCircuitState {
  mode: ActiveCircuitMode;
  activeNodeIds: Set<string>;
  activeEdgeIds: Set<string>;
  firingNodeIds: Set<string>;
  firingEdgeIds: Set<string>;
  statusSummary: string;
}

const STAGE_X: Record<0 | 1 | 2 | 3 | 4, number> = {
  0: 70,
  1: 375,
  2: 685,
  3: 1150,
  4: 1590,
};

function distributeY(count: number, centerY: number, spacing: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [centerY];
  const totalSpan = (count - 1) * spacing;
  const startY = centerY - totalSpan / 2;
  return Array.from({ length: count }, (_, idx) => Math.round(startY + idx * spacing));
}

function truncate(text: string, maxLen: number): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

const EDGE_STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "of",
  "in",
  "on",
  "to",
  "for",
  "with",
  "from",
  "by",
  "and",
  "or",
  "that",
  "this",
  "which",
  "when",
  "into",
  "our",
  "we",
  "it",
  "its",
  "is",
  "are",
  "can",
  "cannot",
  "does",
  "not",
  "using",
  "via",
  "through",
  "during",
  "over",
]);

/**
 * Extracts a concise 2-3 word technical tag from a mechanism or limitation quote
 * so active Bezier connectors show WHAT is being transferred on the wire.
 */
export function summarizeWireTag(prefix: string, text: string | undefined, fallback: string): string {
  const clean = (text || "").replace(/["'“”()[\],.;:]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return `${prefix}: ${fallback}`;
  const words = clean
    .split(" ")
    .filter((w) => w.length >= 3 && !EDGE_STOP_WORDS.has(w.toLowerCase()));
  const picked = (words.length >= 2 ? words : clean.split(" ")).slice(0, 2).join(" ");
  return truncate(`${prefix}: ${picked || fallback}`, 21);
}

export interface PinchTransformInput {
  initialDistance: number;
  currentDistance: number;
  initialMidpoint: { x: number; y: number };
  currentMidpoint: { x: number; y: number };
  initialScale: number;
  initialPan: { x: number; y: number };
  minScale?: number;
  maxScale?: number;
}

/**
 * Computes new canvas scale and pan offset for a two-finger pinch gesture,
 * anchoring the world point under the initial midpoint to the live midpoint.
 */
export function computePinchTransform(input: PinchTransformInput): {
  scale: number;
  pan: { x: number; y: number };
} {
  const minScale = input.minScale ?? 0.3;
  const maxScale = input.maxScale ?? 1.8;
  const safeInitDist = Math.max(1, input.initialDistance);
  const safeCurrDist = Math.max(1, input.currentDistance);
  const rawScale = input.initialScale * (safeCurrDist / safeInitDist);
  const nextScale = Number(Math.max(minScale, Math.min(maxScale, rawScale)).toFixed(3));

  const worldAnchorX = (input.initialMidpoint.x - input.initialPan.x) / input.initialScale;
  const worldAnchorY = (input.initialMidpoint.y - input.initialPan.y) / input.initialScale;

  return {
    scale: nextScale,
    pan: {
      x: Math.round(input.currentMidpoint.x - worldAnchorX * nextScale),
      y: Math.round(input.currentMidpoint.y - worldAnchorY * nextScale),
    },
  };
}

/**
 * Maps live streaming progress text from POST /api/pipeline/run?stream=1 to canvas stage 0..4.
 */
export function computeStageFromProgressMessage(message: string | null): 0 | 1 | 2 | 3 | 4 {
  if (!message) return 0;
  const lower = message.toLowerCase();
  if (lower.includes("step 5/5") || lower.includes("synthesiz") || lower.includes("adversar")) {
    return 4;
  }
  if (lower.includes("step 4/5") || lower.includes("embed") || lower.includes("goldilocks")) {
    return 3;
  }
  if (lower.includes("step 3/5") || lower.includes("facet") || lower.includes("deduplicat")) {
    return 2;
  }
  if (lower.includes("step 2/5") || lower.includes("retriev") || lower.includes("arxiv")) {
    return 1;
  }
  return 0;
}

/**
 * Active-only lighting state machine:
 * - Dormant by default (zero active nodes/edges when idle & nothing hovered/selected).
 * - Live run / Replay wave lights up only stages up to current active stage (and fires pulses on active edge stage).
 * - Hover/Click focus lights up ONLY the upstream + downstream connected causal circuit for that node.
 */
export function computeActiveCircuit(params: {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  isRunning: boolean;
  liveStage: 0 | 1 | 2 | 3 | 4;
  isReplaying: boolean;
  replayStage: 0 | 1 | 2 | 3 | 4;
  focusNodeId: string | null;
  progressMessage?: string | null;
}): ActiveCircuitState {
  const {
    nodes,
    edges,
    isRunning,
    liveStage,
    isReplaying,
    replayStage,
    focusNodeId,
    progressMessage,
  } = params;

  const activeNodeIds = new Set<string>();
  const activeEdgeIds = new Set<string>();
  const firingNodeIds = new Set<string>();
  const firingEdgeIds = new Set<string>();

  if (isRunning) {
    for (const n of nodes) {
      if (n.stage <= liveStage) activeNodeIds.add(n.id);
      if (n.stage === liveStage) firingNodeIds.add(n.id);
    }
    for (const e of edges) {
      if (e.stage <= liveStage) activeEdgeIds.add(e.id);
      if (e.stage === liveStage) firingEdgeIds.add(e.id);
    }
    return {
      mode: "live",
      activeNodeIds,
      activeEdgeIds,
      firingNodeIds,
      firingEdgeIds,
      statusSummary:
        progressMessage || `Stage ${liveStage + 1}/5 active — streaming live Gemini pipeline...`,
    };
  }

  if (isReplaying) {
    for (const n of nodes) {
      if (n.stage <= replayStage) activeNodeIds.add(n.id);
      if (n.stage === replayStage) firingNodeIds.add(n.id);
    }
    for (const e of edges) {
      if (e.stage <= replayStage) activeEdgeIds.add(e.id);
      if (e.stage === replayStage) firingEdgeIds.add(e.id);
    }
    const stageMessages: Record<0 | 1 | 2 | 3 | 4, string> = {
      0: "01 IDEA · Parsing research prompt & Goldilocks similarity band...",
      1: "02 RETRIEVAL · Querying arXiv, Semantic Scholar & OpenAlex indexes...",
      2: "03 EXTRACTION · Pulling verbatim Mechanism A & Limitation B quotes...",
      3: "04 CONNECTION · Bridging Mechanism A → Limitation B & running Adversary...",
      4: "05 VERDICT · Scoring 5 rubric gates into Shipped Leads & Killed candidates",
    };
    return {
      mode: "replay",
      activeNodeIds,
      activeEdgeIds,
      firingNodeIds,
      firingEdgeIds,
      statusSummary: stageMessages[replayStage],
    };
  }

  if (focusNodeId && nodes.some((n) => n.id === focusNodeId)) {
    activeNodeIds.add(focusNodeId);
    firingNodeIds.add(focusNodeId);

    // BFS upstream (inputs feeding into focusNodeId)
    const upQueue = [focusNodeId];
    while (upQueue.length > 0) {
      const curr = upQueue.shift()!;
      for (const e of edges) {
        if (e.targetId === curr) {
          activeEdgeIds.add(e.id);
          firingEdgeIds.add(e.id);
          if (!activeNodeIds.has(e.sourceId)) {
            activeNodeIds.add(e.sourceId);
            upQueue.push(e.sourceId);
          }
        }
      }
    }

    // BFS downstream (outputs driven by focusNodeId)
    const downQueue = [focusNodeId];
    while (downQueue.length > 0) {
      const curr = downQueue.shift()!;
      for (const e of edges) {
        if (e.sourceId === curr) {
          activeEdgeIds.add(e.id);
          firingEdgeIds.add(e.id);
          if (!activeNodeIds.has(e.targetId)) {
            activeNodeIds.add(e.targetId);
            downQueue.push(e.targetId);
          }
        }
      }
    }

    const focused = nodes.find((n) => n.id === focusNodeId)!;
    const summary = focused.detailText
      ? `${focused.detailLabel || focused.meta} · ${truncate(focused.detailText, 118)}`
      : `${focused.meta} · ${focused.title}`;

    return {
      mode: "focus",
      activeNodeIds,
      activeEdgeIds,
      firingNodeIds,
      firingEdgeIds,
      statusSummary: summary,
    };
  }

  return {
    mode: "dormant",
    activeNodeIds,
    activeEdgeIds,
    firingNodeIds,
    firingEdgeIds,
    statusSummary:
      "Circuit idle · Hover or click any node to light up its path, or Replay Activation",
  };
}

/**
 * Deterministically transforms an IdeaRunResult into a 5-stage 2D node-and-edge graph
 * (Idea -> Retrieval Sources -> Paper Nodes with Extracted Quotes -> Connection Bridges -> Shipped & Killed Leads).
 */
export function buildResearchCanvasGraph(run: IdeaRunResult): CanvasGraphData {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
  const comboLookup: Record<string, ComboRecord> = {};
  const paperLookup: CanvasGraphData["paperLookup"] = {};

  const fullPapersById = new Map<string, PaperRecord>();
  for (const p of run.papers || []) {
    fullPapersById.set(p.id, p);
  }

  const allCombos: ComboRecord[] = [
    ...run.shippedCombos,
    ...run.killedCombos.slice(0, 3),
  ];
  for (const c of allCombos) {
    comboLookup[c.id] = c;
  }

  // Collect unique anchor papers referenced by shipped + killed combos
  const paperRoles = new Map<string, Set<"mechanism" | "limitation">>();
  const orderedPaperIds: string[] = [];

  const ensurePaperEntry = (
    paperId: string,
    title: string,
    url: string | undefined,
    publishedDate: string | undefined,
    domain: AiDomainId,
    role: "mechanism" | "limitation",
    quote: string | undefined,
    comboId: string
  ) => {
    const full = fullPapersById.get(paperId);
    if (!paperLookup[paperId]) {
      orderedPaperIds.push(paperId);
      paperLookup[paperId] = {
        id: paperId,
        title: full?.title || title,
        url: full?.url || url,
        publishedDate: full?.publishedDate || publishedDate,
        domain: full?.facets?.inferredDomain || full?.domain || domain,
        abstract: full?.abstract,
        authors: full?.authors,
        mechanismQuote: role === "mechanism" ? quote : full?.facets?.mechanismQuote,
        limitationQuote: role === "limitation" ? quote : full?.facets?.limitationQuote,
        connectedComboIds: [comboId],
      };
    } else {
      if (!paperLookup[paperId].connectedComboIds.includes(comboId)) {
        paperLookup[paperId].connectedComboIds.push(comboId);
      }
      if (role === "mechanism" && quote && !paperLookup[paperId].mechanismQuote) {
        paperLookup[paperId].mechanismQuote = quote;
      }
      if (role === "limitation" && quote && !paperLookup[paperId].limitationQuote) {
        paperLookup[paperId].limitationQuote = quote;
      }
    }
    if (!paperRoles.has(paperId)) paperRoles.set(paperId, new Set());
    paperRoles.get(paperId)!.add(role);
  };

  for (const combo of allCombos) {
    ensurePaperEntry(
      combo.paperAId,
      combo.paperATitle,
      combo.paperAUrl,
      combo.paperAPublishedDate,
      combo.paperADomain || combo.domain || run.domain,
      "mechanism",
      combo.mechanismQuoteA,
      combo.id
    );
    ensurePaperEntry(
      combo.paperBId,
      combo.paperBTitle,
      combo.paperBUrl,
      combo.paperBPublishedDate,
      combo.paperBDomain || combo.domain || run.domain,
      "limitation",
      combo.limitationQuoteB,
      combo.id
    );
  }

  // Fallback if no combos exist yet: surface up to 4 retrieved papers
  if (orderedPaperIds.length === 0 && run.papers.length > 0) {
    for (const p of run.papers.slice(0, 4)) {
      orderedPaperIds.push(p.id);
      paperLookup[p.id] = {
        id: p.id,
        title: p.title,
        url: p.url,
        publishedDate: p.publishedDate,
        domain: p.facets?.inferredDomain || p.domain || run.domain,
        abstract: p.abstract,
        authors: p.authors,
        mechanismQuote: p.facets?.mechanismQuote,
        limitationQuote: p.facets?.limitationQuote,
        connectedComboIds: [],
      };
    }
  }

  const maxVerticalItems = Math.max(3, orderedPaperIds.length, allCombos.length);
  const canvasHeight = Math.max(800, maxVerticalItems * 172 + 160);
  const centerY = Math.round(canvasHeight / 2);

  const domainCfg = getDomainConfig(run.domain);
  const topExpandedQuery = run.expandedQueries[0]
    ? truncate(run.expandedQueries[0], 54)
    : truncate(run.prompt, 54);

  // Stage 0: Idea Node
  const ideaNodeId = "node_idea_root";
  nodes.push({
    id: ideaNodeId,
    kind: "idea",
    stage: 0,
    x: STAGE_X[0],
    y: centerY - 68,
    width: 242,
    height: 136,
    title: truncate(run.prompt, 64),
    subtitle: `${domainCfg.shortLabel} · Band [${domainCfg.goldilocksMin.toFixed(2)}–${domainCfg.goldilocksMax.toFixed(2)}]`,
    meta: run.funnel.fromCache ? "Cached Hero Run" : "Live Gemini Run",
    detailLabel: "EXPANDED QUERY",
    detailText: topExpandedQuery,
    tone: "cyan",
    badgeText: run.allowCrossDomain ? "Cross-Domain ON" : "Within-Domain",
  });

  // Stage 1: Retrieval Source Nodes (arXiv, Semantic Scholar, OpenAlex)
  const sourceDefs: Array<{
    key: "arxiv" | "semantic_scholar" | "openalex";
    label: string;
    status: IdeaRunResult["sourceStatus"]["arxiv"];
    tone: CanvasTone;
  }> = [
    { key: "arxiv", label: "arXiv Queue", status: run.sourceStatus.arxiv, tone: "cyan" },
    {
      key: "semantic_scholar",
      label: "Semantic Scholar",
      status: run.sourceStatus.semanticScholar,
      tone: "violet",
    },
    { key: "openalex", label: "OpenAlex", status: run.sourceStatus.openAlex, tone: "cyan" },
  ];

  const sourceYs = distributeY(sourceDefs.length, centerY, 175);
  const activeSourceIds: string[] = [];

  sourceDefs.forEach((src, idx) => {
    const nodeId = `node_source_${src.key}`;
    const isOk = src.status.status === "ok";
    const statusText =
      src.status.status === "ok"
        ? `${src.status.count} papers retrieved`
        : src.status.status === "rate_limited_429"
          ? "429 Graceful Fallback"
          : src.status.status === "skipped"
            ? "Cached"
            : "Error fallback";

    if (isOk || src.key === "arxiv") {
      activeSourceIds.push(nodeId);
    }

    nodes.push({
      id: nodeId,
      kind: "source",
      stage: 1,
      x: STAGE_X[1],
      y: sourceYs[idx] - 46,
      width: 224,
      height: 92,
      title: src.label,
      subtitle: statusText,
      meta:
        src.key === "arxiv"
          ? `${run.funnel.queriesExpanded} queries · 1 req/3s`
          : src.key === "semantic_scholar"
            ? "S2 Graph · Graceful 429"
            : "OpenAlex · Citations",
      tone: isOk ? src.tone : "slate",
      sourceKey: src.key,
    });

    edges.push({
      id: `edge_${ideaNodeId}__${nodeId}`,
      sourceId: ideaNodeId,
      targetId: nodeId,
      stage: 1,
      tone: isOk ? src.tone : "slate",
      label: isOk ? `${src.status.count} papers` : "429 fallback",
    });
  });

  // Stage 2: Paper Nodes (Mechanism A in cyan, Limitation B in violet) with visible EXTRACTED QUOTE
  const visiblePaperIds = orderedPaperIds.slice(0, 8);
  const paperSpacing = Math.min(168, Math.max(138, 660 / Math.max(1, visiblePaperIds.length)));
  const paperYs = distributeY(visiblePaperIds.length, centerY, paperSpacing);

  visiblePaperIds.forEach((paperId, idx) => {
    const info = paperLookup[paperId];
    const roles = paperRoles.get(paperId);
    const hasMech = roles?.has("mechanism") ?? false;
    const hasLim = roles?.has("limitation") ?? false;
    const paperRole: CanvasNode["paperRole"] =
      hasMech && hasLim ? "both" : hasMech ? "mechanism" : hasLim ? "limitation" : "context";
    const tone: CanvasTone = paperRole === "limitation" ? "violet" : "cyan";
    const nodeId = `node_paper_${paperId}`;
    const pDom = getDomainConfig(info.domain);

    const extractedLabel =
      paperRole === "limitation"
        ? "EXTRACTED LIMITATION"
        : paperRole === "both"
          ? "EXTRACTED MECH & LIM"
          : "EXTRACTED MECHANISM";
    const rawExcerpt =
      paperRole === "limitation"
        ? info.limitationQuote || info.mechanismQuote
        : info.mechanismQuote || info.limitationQuote;

    nodes.push({
      id: nodeId,
      kind: "paper",
      stage: 2,
      x: STAGE_X[2],
      y: paperYs[idx] - 62,
      width: 292,
      height: 124,
      title: truncate(info.title, 54),
      subtitle: `${pDom.shortLabel}${info.publishedDate ? ` · ${info.publishedDate}` : ""}`,
      meta:
        paperRole === "mechanism"
          ? "Mechanism A"
          : paperRole === "limitation"
            ? "Limitation B"
            : paperRole === "both"
              ? "Mechanism A + Limitation B"
              : "Retrieved Paper",
      detailLabel: extractedLabel,
      detailText: rawExcerpt ? `“${truncate(rawExcerpt, 86)}”` : undefined,
      tone,
      paperRole,
      paperId,
    });

    const sourceParentId =
      activeSourceIds[idx % Math.max(1, activeSourceIds.length)] || "node_source_arxiv";
    edges.push({
      id: `edge_${sourceParentId}__${nodeId}`,
      sourceId: sourceParentId,
      targetId: nodeId,
      stage: 2,
      tone,
      label: paperRole === "limitation" ? "Extract Lim" : "Extract Mech",
    });
  });

  // Stage 3 (Connection Bridges showing HOW IT CONNECTS) & Stage 4 (Shipped Leads / Killed Candidates)
  const comboSpacing = Math.max(176, Math.min(220, 660 / Math.max(1, allCombos.length)));
  const comboYs = distributeY(allCombos.length, centerY, comboSpacing);

  allCombos.forEach((combo, idx) => {
    const isKilled = combo.status === "killed";
    const bridgeId = `node_bridge_${combo.id}`;
    const outcomeId = `node_outcome_${combo.id}`;
    const bridgeTone: CanvasTone = isKilled
      ? "crimson"
      : combo.isCrossDomain
        ? "crimson"
        : "violet";
    const outcomeTone: CanvasTone = isKilled
      ? "crimson"
      : combo.isCrossDomain
        ? "crimson"
        : "cyan";

    const domA = getDomainConfig(combo.paperADomain || combo.domain || run.domain);
    const domB = getDomainConfig(combo.paperBDomain || combo.domain || run.domain);
    const jumpLabel = combo.isCrossDomain
      ? combo.crossDomainJumpLabel || `${domA.shortLabel} → ${domB.shortLabel}`
      : `${domB.shortLabel} Bridge`;

    nodes.push({
      id: bridgeId,
      kind: "bridge",
      stage: 3,
      x: STAGE_X[3],
      y: comboYs[idx] - 66,
      width: 286,
      height: 132,
      title: jumpLabel,
      subtitle: `Cosine ${combo.wholePaperCosine.toFixed(2)} · Mech→Lim ${combo.mechLimSimilarity.toFixed(2)}${combo.citationDisjoint ? " · Disjoint" : ""}`,
      meta: `${combo.adversary.verdict} · Risk ${combo.noveltyReport.residualRisk.toUpperCase()}`,
      detailLabel: isKilled ? "WHY REJECTED" : "HOW IT CONNECTS",
      detailText: isKilled
        ? truncate(
            combo.killReasons[0] || combo.adversary.strongestObjection || combo.hypothesis,
            92
          )
        : truncate(combo.hypothesis, 96),
      tone: bridgeTone,
      isCrossDomain: combo.isCrossDomain,
      comboId: combo.id,
    });

    const paperANodeId = `node_paper_${combo.paperAId}`;
    const paperBNodeId = `node_paper_${combo.paperBId}`;

    if (nodes.some((n) => n.id === paperANodeId)) {
      edges.push({
        id: `edge_${paperANodeId}__${bridgeId}`,
        sourceId: paperANodeId,
        targetId: bridgeId,
        stage: 3,
        tone: isKilled ? "slate" : combo.isCrossDomain ? "crimson" : "cyan",
        isCrossDomain: combo.isCrossDomain,
        isKilledPath: isKilled,
        label: summarizeWireTag("Mech", combo.mechanismQuoteA, "Method A"),
      });
    }
    if (nodes.some((n) => n.id === paperBNodeId)) {
      edges.push({
        id: `edge_${paperBNodeId}__${bridgeId}`,
        sourceId: paperBNodeId,
        targetId: bridgeId,
        stage: 3,
        tone: isKilled ? "slate" : "violet",
        isCrossDomain: combo.isCrossDomain,
        isKilledPath: isKilled,
        label: summarizeWireTag("Fixes", combo.limitationQuoteB, "Limit B"),
      });
    }

    nodes.push({
      id: outcomeId,
      kind: isKilled ? "killed" : "lead",
      stage: 4,
      x: STAGE_X[4],
      y: comboYs[idx] - 66,
      width: 296,
      height: 132,
      title: truncate(combo.title, 62),
      subtitle: isKilled
        ? `Rubric ${combo.rubric.total}/100 · ${combo.modelUsed}`
        : `Rubric ${combo.rubric.total}/100 · ${combo.modelUsed}`,
      meta: isKilled
        ? `Killed · Rubric ${combo.rubric.total}/100`
        : combo.isCrossDomain
          ? "Shipped · Cross-Domain Jump"
          : "Shipped · Within-Domain",
      detailLabel: isKilled ? "GATE FAILURE" : "1-DAY DECISIVE TEST",
      detailText: isKilled
        ? truncate(combo.killReasons[0] || "Failed deterministic rubric gate", 82)
        : truncate(combo.cheapestDecisiveTest, 86),
      tone: outcomeTone,
      score: combo.rubric.total,
      isCrossDomain: combo.isCrossDomain,
      comboId: combo.id,
    });

    edges.push({
      id: `edge_${bridgeId}__${outcomeId}`,
      sourceId: bridgeId,
      targetId: outcomeId,
      stage: 4,
      tone: outcomeTone,
      isCrossDomain: combo.isCrossDomain,
      isKilledPath: isKilled,
      label: isKilled
        ? `Killed · ${combo.rubric.total}/100`
        : `5/5 gates · ${combo.rubric.total}/100`,
    });
  });

  return {
    nodes,
    edges,
    width: 1960,
    height: canvasHeight,
    paperLookup,
    comboLookup,
  };
}
