import test from "node:test";
import assert from "node:assert/strict";
import {
  validateCitedPaperIds,
  sanitizeNoveltyLanguage,
  hasBannedNoveltyClaim,
  buildNoveltyStatusStatement,
  computeResidualNoveltyRisk,
} from "../lib/citations";

test("validateCitedPaperIds accepts retrieved arXiv IDs with version/prefix variations", () => {
  const pool = ["arxiv_2308_04079", "2308.04079", "2309.16653v2", "arxiv_2404_07191"];
  const res = validateCitedPaperIds(["arXiv:2308.04079v1", "2309.16653"], pool);
  assert.equal(res.valid, true);
  assert.equal(res.validIds.length, 2);
  assert.equal(res.invalidIds.length, 0);
});

test("validateCitedPaperIds rejects fabricated / unretrieved paper IDs", () => {
  const pool = ["2308.04079", "2305.16213"];
  const res = validateCitedPaperIds(["2308.04079", "2501.99999"], pool);
  assert.equal(res.valid, false);
  assert.deepEqual(res.invalidIds, ["2501.99999"]);
  assert.deepEqual(res.validIds, ["2308.04079"]);
});

test("sanitizeNoveltyLanguage removes prohibited novel/discovery overclaims", () => {
  const raw = "This novel discovery proves a groundbreaking discovery for 3D generation.";
  assert.equal(hasBannedNoveltyClaim(raw), true);
  const clean = sanitizeNoveltyLanguage(raw);
  assert.equal(hasBannedNoveltyClaim(clean), false);
  assert.ok(clean.includes("candidate"));
});

test("buildNoveltyStatusStatement includes date and searched sources without claiming novelty", () => {
  const stmt = buildNoveltyStatusStatement(0, "2027-01-01", ["arXiv", "OpenAlex"]);
  assert.ok(stmt.includes("2027-01-01"));
  assert.ok(stmt.includes("No prior art found"));
  assert.equal(hasBannedNoveltyClaim(stmt), false);
});

test("computeResidualNoveltyRisk elevates risk when degraded to arXiv-only or adversary weakens", () => {
  assert.equal(
    computeResidualNoveltyRisk({
      coOccurrenceHits: 0,
      adversaryVerdict: "survives",
      adversaryTrivialityRisk: "low",
      degradedToArxivOnly: false,
    }),
    "low"
  );
  assert.equal(
    computeResidualNoveltyRisk({
      coOccurrenceHits: 0,
      adversaryVerdict: "survives",
      adversaryTrivialityRisk: "low",
      degradedToArxivOnly: true,
    }),
    "medium"
  );
  assert.equal(
    computeResidualNoveltyRisk({
      coOccurrenceHits: 4,
      adversaryVerdict: "survives",
      adversaryTrivialityRisk: "low",
      degradedToArxivOnly: false,
    }),
    "high"
  );
});
