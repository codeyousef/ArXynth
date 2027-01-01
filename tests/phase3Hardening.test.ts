import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { filterRenderableCitations, isSafeExternalPaperUrl } from "../lib/citations";
import {
  VERIFIED_BACKTESTS,
  findPrecomputedComboById,
  PRESETS,
} from "../lib/demoData";
import { formatComboMarkdown } from "../lib/markdownExport";

const BANNED_OVERCLAIM_RE = /\b(novel|novelty proven|breakthrough discovery|scientific discovery|proven discovery)\b/i;

test("Phase 3: filterRenderableCitations suppresses all IDs when citationsValidated is false and filters malformed IDs", () => {
  assert.deepEqual(
    filterRenderableCitations({
      citationsValidated: false,
      citedPaperIds: ["arxiv:2309.06180", "arxiv:2309.17453"],
    }),
    []
  );

  assert.deepEqual(
    filterRenderableCitations({
      citationsValidated: true,
      citedPaperIds: [
        "arxiv:2309.06180",
        "arxiv:2309.06180",
        "doi:10.1145/3600006.3613165",
        "not a valid id!",
        "javascript:alert(1)",
        "",
      ],
    }),
    ["arxiv:2309.06180", "doi:10.1145/3600006.3613165"]
  );
});

test("Phase 3: isSafeExternalPaperUrl allows only valid http/https links", () => {
  assert.equal(isSafeExternalPaperUrl("https://arxiv.org/abs/2309.06180"), true);
  assert.equal(isSafeExternalPaperUrl("https://doi.org/10.1145/3600006.3613165"), true);
  assert.equal(isSafeExternalPaperUrl("http://arxiv.org/abs/2309.17453"), true);
  assert.equal(isSafeExternalPaperUrl("javascript:alert(1)"), false);
  assert.equal(isSafeExternalPaperUrl("data:text/html,<script>"), false);
  assert.equal(isSafeExternalPaperUrl("/relative/path"), false);
  assert.equal(isSafeExternalPaperUrl(""), false);
  assert.equal(isSafeExternalPaperUrl(undefined), false);
});

test("Phase 3: all 8 preset domains include paper published dates, verbatim quotes, and non-overclaiming copy", () => {
  assert.equal(PRESETS.length, 8);
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;

  for (const preset of PRESETS) {
    assert.ok(preset.result.shippedCombos.length >= 1, `Preset ${preset.key} must have shipped combos`);
    for (const combo of preset.result.shippedCombos) {
      assert.match(
        combo.paperAPublishedDate || "",
        isoDateRe,
        `${combo.id} missing ISO paperAPublishedDate`
      );
      assert.match(
        combo.paperBPublishedDate || "",
        isoDateRe,
        `${combo.id} missing ISO paperBPublishedDate`
      );
      assert.ok(combo.mechanismQuoteA.length >= 20, `${combo.id} missing mechanismQuoteA`);
      assert.ok(combo.limitationQuoteB.length >= 20, `${combo.id} missing limitationQuoteB`);
      assert.equal(BANNED_OVERCLAIM_RE.test(combo.title), false, `${combo.id} title overclaims`);
      assert.equal(BANNED_OVERCLAIM_RE.test(combo.hypothesis), false, `${combo.id} hypothesis overclaims`);
      assert.equal(
        BANNED_OVERCLAIM_RE.test(combo.noveltyReport.statusStatement),
        false,
        `${combo.id} statusStatement overclaims`
      );
    }
  }
});

test("Phase 3: formatComboMarkdown includes dates, prior-art searches, validated citations only, and non-affiliation footer", () => {
  const found = findPrecomputedComboById("combo_llm_paged_sink_retrieval");
  assert.ok(found, "Hero cross-domain combo must exist");

  const md = formatComboMarkdown(found.combo, found.presetPrompt);
  assert.ok(md.includes("2023-09-12"), "Markdown must include Paper A published date");
  assert.ok(md.includes("2023-09-29"), "Markdown must include Paper B published date");
  assert.ok(md.includes("**Novelty Fingerprint Searches:**"), "Markdown must include searches section");
  assert.ok(md.includes("**Closest Prior Art:**"), "Markdown must include closest prior art section");
  assert.ok(md.includes("not affiliated with arXiv"), "Markdown must include non-affiliation notice");

  // Unvalidated citations must never render in Markdown export
  const unvalidatedCombo = {
    ...found.combo,
    adversary: {
      ...found.combo.adversary,
      citationsValidated: false,
      citedPaperIds: ["arxiv:9999.99999"],
    },
  };
  const mdUnvalidated = formatComboMarkdown(unvalidatedCombo, found.presetPrompt);
  assert.equal(
    mdUnvalidated.includes("arxiv:9999.99999"),
    false,
    "Unvalidated citations must never appear in exported Markdown"
  );
});

test("Phase 3: all 4 historical backtests carry labeled dates and honest pass/fail status", () => {
  assert.ok(VERIFIED_BACKTESTS.length >= 4);
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;

  for (const bt of VERIFIED_BACKTESTS) {
    assert.match(bt.heldOutPaper.publishedDate, isoDateRe);
    assert.match(bt.sourcePaperA.publishedDate, isoDateRe);
    assert.match(bt.sourcePaperB.publishedDate, isoDateRe);
    assert.match(bt.cutoffDate, isoDateRe);
    assert.ok(bt.status === "pass" || bt.status === "fail");
    assert.ok(bt.sourcePaperA.publishedDate <= bt.cutoffDate);
    assert.ok(bt.sourcePaperB.publishedDate <= bt.cutoffDate);
    assert.ok(bt.heldOutPaper.publishedDate > bt.cutoffDate);
  }
});

test("Phase 3: findPrecomputedComboById resolves hero cross-domain combo with dates intact", () => {
  const hero = findPrecomputedComboById("combo_llm_paged_sink_retrieval");
  assert.ok(hero);
  assert.equal(hero.combo.isCrossDomain, true);
  assert.equal(hero.combo.paperAPublishedDate, "2023-09-12");
  assert.equal(hero.combo.paperBPublishedDate, "2023-09-29");
});

test("Phase 3: SUBMISSION.md has 150-300 word Gemini API usage block without overclaims", () => {
  const submissionPath = path.join(process.cwd(), "SUBMISSION.md");
  const content = fs.readFileSync(submissionPath, "utf8");

  assert.ok(content.includes("# ArXynth"));
  assert.ok(content.includes("not affiliated with"));
  assert.ok(content.includes("90-Second Demo Script"));
  assert.ok(content.includes("Demo Video Shot List"));
  assert.ok(content.includes("Screenshots List"));
  assert.ok(content.includes("Eligibility & Submission Fields Checklist"));

  const match = content.match(
    /<!-- GEMINI_USAGE_START -->([\s\S]*?)<!-- GEMINI_USAGE_END -->/
  );
  assert.ok(match, "SUBMISSION.md must include GEMINI_USAGE_START/END markers");

  const usageWords = match[1]
    .replace(/[`*_#>-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  assert.ok(
    usageWords.length >= 150 && usageWords.length <= 300,
    `Gemini usage must be 150-300 words, got ${usageWords.length}`
  );
  assert.equal(
    /\b(novel|discovery)\b/i.test(match[1]),
    false,
    "Gemini usage section must not claim novel or discovery"
  );
});

test("Phase 3: GitHub Actions CI uses latest LTS Node and handles missing lockfile cleanly", () => {
  const ciPath = path.join(process.cwd(), ".github", "workflows", "ci.yml");
  const ciYaml = fs.readFileSync(ciPath, "utf8");

  assert.ok(
    /node-version:\s*["']?lts\/\*["']?/.test(ciYaml),
    "CI workflow must target latest LTS Node (lts/*)"
  );
  assert.equal(
    /cache:\s*["']?npm["']?/.test(ciYaml),
    false,
    "CI workflow must not require package-lock.json via setup-node cache: npm"
  );
  assert.ok(
    ciYaml.includes("package-lock.json") && ciYaml.includes("npm install"),
    "CI workflow must fall back to npm install when package-lock.json is absent"
  );
});
