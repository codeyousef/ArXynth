import { filterRenderableCitations } from "./citations";
import { getDomainConfig } from "./domains";
import type { ComboRecord } from "./types";

export function formatComboMarkdown(combo: ComboRecord, ideaPrompt?: string): string {
  const domainLabel = combo.domain ? getDomainConfig(combo.domain).label : "AI Research";
  const crossDomainTag = combo.isCrossDomain
    ? ` | **Cross-Domain Jump:** ${combo.crossDomainJumpLabel || `${combo.paperADomain} → ${combo.paperBDomain}`}`
    : "";

  const lines: string[] = [
    `# ${combo.title}`,
    "",
    `> **Status:** ${combo.status === "shipped" ? "Shipped Research Lead" : "Killed by Rubric Gate"} | **Domain:** ${domainLabel}${crossDomainTag} | **Rubric Score:** ${combo.rubric.total}/100 | **Model:** ${combo.modelUsed}`,
    `> **Novelty Disclaimer:** ${combo.noveltyReport.statusStatement}`,
    `> **Permalink:** \`/combos/${combo.id}\``,
    "",
  ];

  if (ideaPrompt) {
    lines.push("## Target Research Idea", "", ideaPrompt, "");
  }

  const offsetAStr = combo.mechanismQuoteOffsetA
    ? ` _(abstract offset [${combo.mechanismQuoteOffsetA.start}–${combo.mechanismQuoteOffsetA.end}])_`
    : "";
  const offsetBStr = combo.limitationQuoteOffsetB
    ? ` _(abstract offset [${combo.limitationQuoteOffsetB.start}–${combo.limitationQuoteOffsetB.end}])_`
    : "";

  const dateAStr = combo.paperAPublishedDate ? ` · ${combo.paperAPublishedDate}` : "";
  const dateBStr = combo.paperBPublishedDate ? ` · ${combo.paperBPublishedDate}` : "";

  lines.push(
    "## Source Papers",
    `- **Paper A (Mechanism):** ${combo.paperATitle} (\`${combo.paperAId}\`${dateAStr})${combo.paperAUrl ? ` — ${combo.paperAUrl}` : ""}`,
    `- **Paper B (Limitation):** ${combo.paperBTitle} (\`${combo.paperBId}\`${dateBStr})${combo.paperBUrl ? ` — ${combo.paperBUrl}` : ""}`,
    `- **Goldilocks Cosine:** ${combo.wholePaperCosine.toFixed(2)} | **Mechanism->Limitation Similarity:** ${combo.mechLimSimilarity.toFixed(2)} | **Citation Disjoint:** ${combo.citationDisjoint ? "Yes" : "No"} | **Author Disjoint:** ${combo.authorDisjoint === false ? "No" : "Yes"}`,
    "",
    "## Verbatim Evidence Quotes",
    `- **Mechanism Quote (Paper A):** "${combo.mechanismQuoteA}"${offsetAStr}`,
    `- **Stated Limitation Quote (Paper B):** "${combo.limitationQuoteB}"${offsetBStr}`,
    "",
    "## Hypothesis",
    combo.hypothesis,
    "",
    "## Why Authors Missed It",
    combo.whyAuthorsMissedIt,
    "",
    "## Predicted Upside (Bounded)",
    combo.predictedUpside,
    "",
    "## Cheapest Decisive Test (<= 1 Day)",
    combo.cheapestDecisiveTest,
    "",
    "## Experiment Skeleton",
    combo.experimentSkeleton,
    "",
    "## Numeric Kill Criteria",
    combo.killCriteria,
    "",
    "## Rubric Breakdown (/100)",
    `| Criterion | Score |`,
    `| --- | --- |`,
    `| Mechanism-Limitation Fit | ${combo.rubric.fit}/25 |`,
    `| Testability (<= 1 Day) | ${combo.rubric.testability}/20 |`,
    `| Novelty Survival | ${combo.rubric.noveltySurvival}/20 |`,
    `| Goldilocks Band | ${combo.rubric.goldilocks}/15 |`,
    `| Sub-community & Citation Disjointness | ${combo.rubric.disjointness}/10 |`,
    `| Bounded Upside | ${combo.rubric.upside}/10 |`,
    ...(combo.rubric.crossDomainBonus
      ? [`| Cross-Domain Bonus (non-gate) | +${combo.rubric.crossDomainBonus} |`]
      : []),
    `| **Total** | **${combo.rubric.total}/100** |`,
    ""
  );

  if (combo.pairScoreBreakdown) {
    const b = combo.pairScoreBreakdown;
    lines.push(
      "## Deterministic Pair Score Breakdown",
      `- Mechanism→Limitation: \`${b.mechLimComponent.toFixed(3)}\` | Goldilocks: \`${b.goldilocksComponent.toFixed(3)}\` | Citation Disjoint: \`${b.citationDisjointComponent.toFixed(3)}\` | Author Disjoint: \`${b.authorDisjointComponent.toFixed(3)}\` | Sub-Community: \`${b.subCommunityComponent.toFixed(3)}\` | Cross-Domain Bonus: \`+${b.crossDomainBonus.toFixed(3)}\` | **Total:** \`${b.totalPairScore.toFixed(3)}\``,
      ""
    );
  }

  const safeCitations = filterRenderableCitations(combo.adversary);
  const fingerprintSummary =
    combo.noveltyReport.searchesRun.length > 0
      ? combo.noveltyReport.searchesRun
          .map((s) => `\`${s.query}\` (${s.source}: ${s.status === "ok" ? `${s.hitCount} hits` : s.status})`)
          .join("; ")
      : "None logged";
  const priorArtSummary =
    combo.noveltyReport.closestPriorArt.length > 0
      ? combo.noveltyReport.closestPriorArt
          .map((art) => `${art.title} (${art.publishedDate}) — ${art.whyNotSame}`)
          .join("; ")
      : `None retrieved in searched sources as of ${combo.noveltyReport.checkedAsOfDate}`;

  lines.push(
    "## Adversarial Vetting, Novelty Fingerprints & Residual Risk",
    `- **Adversary Verdict:** ${combo.adversary.verdict} (Triviality risk: ${combo.adversary.trivialityRisk})`,
    `- **Residual Prior-Art Risk:** ${combo.noveltyReport.residualRisk}`,
    `- **Novelty Fingerprint Searches:** ${fingerprintSummary}`,
    `- **Closest Prior Art:** ${priorArtSummary}`,
    `- **Strongest Objection:** ${combo.adversary.strongestObjection}`,
    `- **Why Still Testable:** ${combo.adversary.whyStillTestable}`,
    `- **Validated Retrieved Citations:** ${safeCitations.length > 0 ? safeCitations.join(", ") : "None"}`,
    "",
    "---",
    "*Generated by ArXynth (not affiliated with arXiv). Metadata retrieved from arXiv, Semantic Scholar, and OpenAlex. Thank you to arXiv for use of its open access interoperability.*"
  );

  return lines.join("\n");
}
