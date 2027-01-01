export interface CitationValidationResult {
  valid: boolean;
  validIds: string[];
  invalidIds: string[];
}

/**
 * Strictly validates that every paper ID cited by an LLM (synthesis or adversary)
 * exists in the retrieved paper pool. Prevents fabricated citations.
 */
export function validateCitedPaperIds(
  citedIds: string[],
  allowedPaperIds: Iterable<string>
): CitationValidationResult {
  const allowedNormalized = new Set<string>();
  for (const id of allowedPaperIds) {
    const clean = normalizePaperRef(id);
    if (clean) allowedNormalized.add(clean);
  }

  const validIds: string[] = [];
  const invalidIds: string[] = [];

  for (const rawId of citedIds) {
    const norm = normalizePaperRef(rawId);
    if (!norm) continue;
    if (allowedNormalized.has(norm)) {
      if (!validIds.includes(rawId)) validIds.push(rawId);
    } else {
      if (!invalidIds.includes(rawId)) invalidIds.push(rawId);
    }
  }

  return {
    valid: invalidIds.length === 0,
    validIds,
    invalidIds,
  };
}

export function normalizePaperRef(ref: string): string {
  return ref
    .trim()
    .toLowerCase()
    .replace(/^arxiv:/, "")
    .replace(/^arxiv_/, "")
    .replace(/v\d+$/, "")
    .replace(/[^a-z0-9._-]/g, "");
}

const BANNED_OVERCLAIM_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\bnovel\s+discovery\b/gi, replacement: "candidate lead" },
  { pattern: /\bgroundbreaking\s+discovery\b/gi, replacement: "testable candidate" },
  { pattern: /\bguaranteed\s+novel\b/gi, replacement: "unmatched in searched sources" },
  { pattern: /\bproven\s+novel\b/gi, replacement: "no prior art found in searched sources" },
  { pattern: /\bnovel\b/gi, replacement: "candidate" },
  { pattern: /\bdiscover(y|ies)\b/gi, replacement: "research lead" },
];

/**
 * Enforces non-overclaiming scientific framing: never claim "novel" or "discovery".
 * Always frame as candidate / lead / no prior art found in searched sources as of <date>.
 */
export function sanitizeNoveltyLanguage(text: string): string {
  let sanitized = text;
  for (const { pattern, replacement } of BANNED_OVERCLAIM_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement);
  }
  return sanitized;
}

export function hasBannedNoveltyClaim(text: string): boolean {
  return /\b(novel|discovery|discoveries)\b/i.test(text);
}

export function buildNoveltyStatusStatement(
  coOccurrenceHits: number,
  checkedAsOfDate: string,
  sourcesSearched: string[]
): string {
  const sourceList = sourcesSearched.join(", ");
  if (coOccurrenceHits === 0) {
    return `No prior art found combining both mechanisms in searched sources (${sourceList}) as of ${checkedAsOfDate}. Treat as an unverified candidate lead.`;
  }
  return `${coOccurrenceHits} adjacent co-occurrence lead(s) found in searched sources (${sourceList}) as of ${checkedAsOfDate}; inspect closest prior art before running experiments.`;
}

export function computeResidualNoveltyRisk(params: {
  coOccurrenceHits: number;
  adversaryVerdict: "survives" | "weakened" | "killed";
  adversaryTrivialityRisk: "low" | "medium" | "high";
  degradedToArxivOnly: boolean;
}): "low" | "medium" | "high" {
  if (
    params.adversaryVerdict === "killed" ||
    params.coOccurrenceHits >= 3 ||
    params.adversaryTrivialityRisk === "high"
  ) {
    return "high";
  }
  if (
    params.adversaryVerdict === "weakened" ||
    params.coOccurrenceHits >= 1 ||
    params.adversaryTrivialityRisk === "medium" ||
    params.degradedToArxivOnly
  ) {
    return "medium";
  }
  return "low";
}
