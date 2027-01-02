import crypto from "node:crypto";
import type { BudgetCounterRecord, IdeaConstraints } from "./types";

export const MODELS = {
  LITE_PRIMARY: "gemini-3.5-flash-lite", // 15 RPM, 500 RPD
  LITE_FALLBACK: "gemini-3.1-flash-lite", // 500 RPD fallback bucket
  FLASH_PRIMARY: "gemini-3.8-flash", // 5 RPM, 20 RPD
  FLASH_FALLBACK: "gemini-3.6-flash", // 20 RPD fallback bucket
  EMBED_PRIMARY: "gemini-embedding-001", // Verified 3072 dims, supports 30-text batch embed in ~1.1s
  EMBED_FALLBACK: "gemini-embedding-2", // Verified 3072 dims fallback
} as const;

export const PROHIBITED_MODELS = new Set(["gemini-2.5-flash-lite"]);

export const BUDGET_LIMITS = {
  FLASH_PRIMARY_DAILY_RESERVE: 18, // out of 20 RPD
  FLASH_FALLBACK_DAILY_RESERVE: 18, // out of 20 RPD
  LITE_PRIMARY_DAILY_RESERVE: 450, // out of 500 RPD
  LITE_FALLBACK_DAILY_RESERVE: 450, // out of 500 RPD
  PER_RUN_FLASH_HARD_CAP: 6, // 3 synthesis + 3 adversary calls max per live run
} as const;

export type ModelTier = "flash" | "lite";

/**
 * Returns YYYY-MM-DD in America/Los_Angeles (Pacific time) so daily budgets reset at midnight Pacific.
 */
export function getPacificDateKey(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

export function createEmptyBudgetCounter(datePacific: string): BudgetCounterRecord {
  return {
    id: `budget_${datePacific}`,
    datePacific,
    flashPrimaryUsed: 0,
    flashFallbackUsed: 0,
    litePrimaryUsed: 0,
    liteFallbackUsed: 0,
    embedCallsUsed: 0,
    updatedAt: new Date().toISOString(),
  };
}

export interface ModelRoutingDecision {
  allowed: boolean;
  model: string;
  bucket: "flashPrimary" | "flashFallback" | "litePrimary" | "liteFallback" | "blocked";
  fallbackUsed: boolean;
  reason?: string;
}

/**
 * Selects the next permitted Gemini model bucket respecting:
 * - Per-run Flash hard cap (6 calls/run)
 * - Daily Pacific reserves (18/20 Flash primary, 18/20 Flash fallback, 450/500 Lite primary, 450/500 Lite fallback)
 * - Automatic Flash -> Flash fallback -> Flash-Lite degradation (never 429 dead page, never gemini-2.5-flash-lite)
 */
export function selectModelForCall(params: {
  tier: ModelTier;
  counter: BudgetCounterRecord;
  runFlashCallsUsed: number;
  skipModels?: string[];
}): ModelRoutingDecision {
  const skip = new Set(params.skipModels ?? []);

  if (params.tier === "flash") {
    const canUseFlashInRun = params.runFlashCallsUsed < BUDGET_LIMITS.PER_RUN_FLASH_HARD_CAP;
    const flashPrimaryExhausted =
      params.counter.flashPrimaryUsed >= BUDGET_LIMITS.FLASH_PRIMARY_DAILY_RESERVE;
    const flashFallbackExhausted =
      params.counter.flashFallbackUsed >= BUDGET_LIMITS.FLASH_FALLBACK_DAILY_RESERVE;

    if (canUseFlashInRun && !skip.has(MODELS.FLASH_PRIMARY) && !flashPrimaryExhausted) {
      return {
        allowed: true,
        model: MODELS.FLASH_PRIMARY,
        bucket: "flashPrimary",
        fallbackUsed: false,
      };
    }

    if (canUseFlashInRun && !skip.has(MODELS.FLASH_FALLBACK) && !flashFallbackExhausted) {
      return {
        allowed: true,
        model: MODELS.FLASH_FALLBACK,
        bucket: "flashFallback",
        fallbackUsed: true,
        reason: flashPrimaryExhausted
          ? `Daily Flash primary reserve (18/20) reached; routed to Flash fallback bucket (${MODELS.FLASH_FALLBACK}).`
          : `Flash primary (${MODELS.FLASH_PRIMARY}) unavailable; routed to Flash fallback bucket (${MODELS.FLASH_FALLBACK}).`,
      };
    }

    // Fallback to Flash-Lite labeled clearly if Flash buckets or per-run Flash cap reached
    if (
      !skip.has(MODELS.LITE_PRIMARY) &&
      params.counter.litePrimaryUsed < BUDGET_LIMITS.LITE_PRIMARY_DAILY_RESERVE
    ) {
      return {
        allowed: true,
        model: MODELS.LITE_PRIMARY,
        bucket: "litePrimary",
        fallbackUsed: true,
        reason: !canUseFlashInRun
          ? `Per-run Flash cap (${BUDGET_LIMITS.PER_RUN_FLASH_HARD_CAP}) reached; degraded to ${MODELS.LITE_PRIMARY}.`
          : flashPrimaryExhausted && flashFallbackExhausted
            ? `Daily Flash reserve (18/20) reached; degraded to ${MODELS.LITE_PRIMARY}.`
            : `Flash buckets transiently unavailable; degraded to ${MODELS.LITE_PRIMARY}.`,
      };
    }

    if (
      !skip.has(MODELS.LITE_FALLBACK) &&
      params.counter.liteFallbackUsed < BUDGET_LIMITS.LITE_FALLBACK_DAILY_RESERVE
    ) {
      return {
        allowed: true,
        model: MODELS.LITE_FALLBACK,
        bucket: "liteFallback",
        fallbackUsed: true,
        reason:
          flashPrimaryExhausted && flashFallbackExhausted
            ? `Primary Flash & Lite reserves reached; degraded to ${MODELS.LITE_FALLBACK}.`
            : `Primary Flash & Lite buckets unavailable; degraded to ${MODELS.LITE_FALLBACK}.`,
      };
    }

    return {
      allowed: false,
      model: MODELS.LITE_FALLBACK,
      bucket: "blocked",
      fallbackUsed: true,
      reason: "All daily Pacific Gemini reserves exhausted; serving cached / precomputed results.",
    };
  }

  // Lite tier routing
  const litePrimaryExhausted =
    params.counter.litePrimaryUsed >= BUDGET_LIMITS.LITE_PRIMARY_DAILY_RESERVE;

  if (!skip.has(MODELS.LITE_PRIMARY) && !litePrimaryExhausted) {
    return {
      allowed: true,
      model: MODELS.LITE_PRIMARY,
      bucket: "litePrimary",
      fallbackUsed: false,
    };
  }

  if (
    !skip.has(MODELS.LITE_FALLBACK) &&
    params.counter.liteFallbackUsed < BUDGET_LIMITS.LITE_FALLBACK_DAILY_RESERVE
  ) {
    return {
      allowed: true,
      model: MODELS.LITE_FALLBACK,
      bucket: "liteFallback",
      fallbackUsed: true,
      reason: litePrimaryExhausted
        ? `Lite primary reserve (450/500) reached; routed to ${MODELS.LITE_FALLBACK}.`
        : `Lite primary (${MODELS.LITE_PRIMARY}) transiently unavailable; routed to ${MODELS.LITE_FALLBACK}.`,
    };
  }

  return {
    allowed: false,
    model: MODELS.LITE_FALLBACK,
    bucket: "blocked",
    fallbackUsed: true,
    reason: "Daily Pacific Lite reserves exhausted; serving cached / precomputed results.",
  };
}

export function applyBudgetIncrement(
  counter: BudgetCounterRecord,
  bucket: ModelRoutingDecision["bucket"] | "embed"
): BudgetCounterRecord {
  const next: BudgetCounterRecord = {
    ...counter,
    updatedAt: new Date().toISOString(),
  };
  if (bucket === "flashPrimary") next.flashPrimaryUsed += 1;
  else if (bucket === "flashFallback") next.flashFallbackUsed += 1;
  else if (bucket === "litePrimary") next.litePrimaryUsed += 1;
  else if (bucket === "liteFallback") next.liteFallbackUsed += 1;
  else if (bucket === "embed") next.embedCallsUsed += 1;
  return next;
}

export function computeIdeaHash(prompt: string, constraints: IdeaConstraints): string {
  const normalized = JSON.stringify({
    prompt: prompt.trim().toLowerCase().replace(/\s+/g, " "),
    datasetConstraint: constraints.datasetConstraint.trim().toLowerCase(),
    computeConstraint: constraints.computeConstraint.trim().toLowerCase(),
    mustUse: constraints.mustUse.trim().toLowerCase(),
    mustAvoid: constraints.mustAvoid.trim().toLowerCase(),
  });
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 20);
}
