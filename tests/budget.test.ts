import test from "node:test";
import assert from "node:assert/strict";
import {
  MODELS,
  PROHIBITED_MODELS,
  BUDGET_LIMITS,
  getPacificDateKey,
  createEmptyBudgetCounter,
  selectModelForCall,
  applyBudgetIncrement,
  computeIdeaHash,
} from "../lib/budget";

test("Prohibited gemini-2.5-flash-lite is never configured in MODELS", () => {
  for (const modelId of Object.values(MODELS)) {
    assert.equal(PROHIBITED_MODELS.has(modelId), false, `Disallowed model present: ${modelId}`);
  }
});

test("getPacificDateKey formats America/Los_Angeles calendar date accurately across UTC midnight", () => {
  // 2027-01-02T03:00:00Z is still 2027-01-01 19:00 PST
  const d1 = new Date("2027-01-02T03:00:00.000Z");
  assert.equal(getPacificDateKey(d1), "2027-01-01");
  // 2027-01-02T08:05:00Z is 2027-01-02 00:05 PST (post midnight rollover)
  const d2 = new Date("2027-01-02T08:05:00.000Z");
  assert.equal(getPacificDateKey(d2), "2027-01-02");
});

test("Flash routing enforces per-run hard cap of 6 and degrades cleanly to Flash-Lite", () => {
  const counter = createEmptyBudgetCounter("2027-01-01");
  const withinCap = selectModelForCall({
    tier: "flash",
    counter,
    runFlashCallsUsed: BUDGET_LIMITS.PER_RUN_FLASH_HARD_CAP - 1,
  });
  assert.equal(withinCap.allowed, true);
  assert.equal(withinCap.model, MODELS.FLASH_PRIMARY);
  assert.equal(withinCap.fallbackUsed, false);

  const atCap = selectModelForCall({
    tier: "flash",
    counter,
    runFlashCallsUsed: BUDGET_LIMITS.PER_RUN_FLASH_HARD_CAP,
  });
  assert.equal(atCap.allowed, true);
  assert.equal(atCap.model, MODELS.LITE_PRIMARY);
  assert.equal(atCap.fallbackUsed, true);
  assert.ok(atCap.reason?.includes("Per-run Flash cap"));
});

test("Daily Flash reserve 18/20 cascades to Flash fallback 3.6-flash then Lite 3.5-flash-lite", () => {
  let counter = createEmptyBudgetCounter("2027-01-01");
  counter.flashPrimaryUsed = BUDGET_LIMITS.FLASH_PRIMARY_DAILY_RESERVE; // 18

  const d1 = selectModelForCall({ tier: "flash", counter, runFlashCallsUsed: 0 });
  assert.equal(d1.model, MODELS.FLASH_FALLBACK);
  assert.equal(d1.fallbackUsed, true);

  counter = { ...counter, flashFallbackUsed: BUDGET_LIMITS.FLASH_FALLBACK_DAILY_RESERVE };
  const d2 = selectModelForCall({ tier: "flash", counter, runFlashCallsUsed: 0 });
  assert.equal(d2.model, MODELS.LITE_PRIMARY);
  assert.equal(d2.fallbackUsed, true);
  assert.ok(d2.reason?.includes("Daily Flash reserve (18/20) reached"));

  // Regression: transient skip/timeout while daily reserve is NOT exhausted must NOT claim 18/20 reached
  const lowUsageCounter = {
    ...createEmptyBudgetCounter("2027-01-01"),
    flashPrimaryUsed: 3,
    flashFallbackUsed: 3,
  };
  const dSkipped = selectModelForCall({
    tier: "flash",
    counter: lowUsageCounter,
    runFlashCallsUsed: 0,
    skipModels: [MODELS.FLASH_PRIMARY, MODELS.FLASH_FALLBACK],
  });
  assert.equal(dSkipped.model, MODELS.LITE_PRIMARY);
  assert.equal(dSkipped.fallbackUsed, true);
  assert.equal(dSkipped.reason?.includes("18/20"), false);
  assert.ok(dSkipped.reason?.includes("transiently unavailable"));

  const dLiteSkipped = selectModelForCall({
    tier: "lite",
    counter: lowUsageCounter,
    runFlashCallsUsed: 0,
    skipModels: [MODELS.LITE_PRIMARY],
  });
  assert.equal(dLiteSkipped.model, MODELS.LITE_FALLBACK);
  assert.equal(dLiteSkipped.reason?.includes("450/500"), false);
  assert.ok(dLiteSkipped.reason?.includes("transiently unavailable"));

  counter = {
    ...counter,
    litePrimaryUsed: BUDGET_LIMITS.LITE_PRIMARY_DAILY_RESERVE,
    liteFallbackUsed: BUDGET_LIMITS.LITE_FALLBACK_DAILY_RESERVE,
  };
  const d3 = selectModelForCall({ tier: "flash", counter, runFlashCallsUsed: 0 });
  assert.equal(d3.allowed, false);
  assert.equal(d3.bucket, "blocked");
});

test("applyBudgetIncrement and computeIdeaHash behave deterministically", () => {
  const c0 = createEmptyBudgetCounter("2027-01-01");
  const c1 = applyBudgetIncrement(c0, "flashPrimary");
  const c2 = applyBudgetIncrement(c1, "litePrimary");
  assert.equal(c2.flashPrimaryUsed, 1);
  assert.equal(c2.litePrimaryUsed, 1);

  const h1 = computeIdeaHash("Faster Text-to-3D ", {
    datasetConstraint: "T3Bench",
    computeConstraint: "1x A100",
    mustUse: "",
    mustAvoid: "",
  });
  const h2 = computeIdeaHash("faster   text-to-3d", {
    datasetConstraint: "t3bench",
    computeConstraint: "1x a100",
    mustUse: "",
    mustAvoid: "",
  });
  assert.equal(h1, h2);
  assert.equal(h1.length, 20);
});
