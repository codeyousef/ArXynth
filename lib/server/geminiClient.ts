import { GoogleGenAI } from "@google/genai";
import {
  applyBudgetIncrement,
  MODELS,
  selectModelForCall,
  type ModelTier,
} from "../budget";
import {
  getTodayBudgetCounter,
  logLlmCall,
  saveBudgetCounter,
} from "./firestoreRepo";
import { buildDeterministicBagVector } from "../pairing";
import type { BudgetCounterRecord } from "../types";

let sharedAiClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  if (!sharedAiClient) {
    sharedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return sharedAiClient;
}

// Short 60-second cooldown for transient timeouts/503s; 10-minute cooldown for Free Tier daily RPD 429s
const modelCooldownUntil = new Map<string, number>();
const OVERLOAD_COOLDOWN_MS = 60_000;
const DAILY_QUOTA_COOLDOWN_MS = 600_000;

function getActiveCooledDownModels(): string[] {
  const now = Date.now();
  const active: string[] = [];
  for (const [model, until] of modelCooldownUntil.entries()) {
    if (until > now) {
      active.push(model);
    } else {
      modelCooldownUntil.delete(model);
    }
  }
  return active;
}

export interface RunBudgetState {
  counter: BudgetCounterRecord;
  runFlashCallsUsed: number;
  runLiteCallsUsed: number;
  runEmbedCallsUsed: number;
  fallbackNotices: string[];
  failedModels: string[];
}

export async function initRunBudgetState(): Promise<RunBudgetState> {
  const counter = await getTodayBudgetCounter();
  return {
    counter,
    runFlashCallsUsed: 0,
    runLiteCallsUsed: 0,
    runEmbedCallsUsed: 0,
    fallbackNotices: [],
    failedModels: getActiveCooledDownModels(),
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface StructuredGeminiCallOptions {
  route: string;
  stage: string;
  tier: ModelTier;
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  budgetState: RunBudgetState;
}

export interface StructuredGeminiResult<T> {
  ok: boolean;
  data?: T;
  modelUsed: string;
  fallbackUsed: boolean;
  error?: string;
}

export async function callGeminiStructured<T>(
  opts: StructuredGeminiCallOptions
): Promise<StructuredGeminiResult<T>> {
  const ai = getGeminiClient();
  if (!ai) {
    await logLlmCall({
      timestamp: new Date().toISOString(),
      route: opts.route,
      stage: opts.stage,
      model: opts.tier === "flash" ? MODELS.FLASH_PRIMARY : MODELS.LITE_PRIMARY,
      fallbackUsed: false,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      latencyMs: 0,
      status: "error",
      errorMessage: "GEMINI_API_KEY is not configured in server environment.",
    });
    return {
      ok: false,
      modelUsed: "unconfigured",
      fallbackUsed: false,
      error: "GEMINI_API_KEY is not configured in server environment.",
    };
  }

  const triedModels: string[] = [];
  let lastError = "";

  // Attempt up to 4 buckets in the verified fallback cascade (3.8-flash -> 3.6-flash -> 3.5-flash-lite -> 3.1-flash-lite)
  for (let attempt = 0; attempt < 4; attempt++) {
    const skipList = Array.from(
      new Set([...getActiveCooledDownModels(), ...opts.budgetState.failedModels, ...triedModels])
    );
    const decision = selectModelForCall({
      tier: opts.tier,
      counter: opts.budgetState.counter,
      runFlashCallsUsed: opts.budgetState.runFlashCallsUsed,
      skipModels: skipList,
    });

    if (!decision.allowed) {
      const msg = decision.reason || "Daily Pacific budget exhausted.";
      opts.budgetState.fallbackNotices.push(msg);
      await logLlmCall({
        timestamp: new Date().toISOString(),
        route: opts.route,
        stage: opts.stage,
        model: decision.model,
        fallbackUsed: true,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        latencyMs: 0,
        status: "budget_blocked",
        errorMessage: msg,
      });
      return {
        ok: false,
        modelUsed: decision.model,
        fallbackUsed: true,
        error: msg,
      };
    }

    if (decision.fallbackUsed && decision.reason) {
      opts.budgetState.fallbackNotices.push(decision.reason);
    }

    triedModels.push(decision.model);
    const t0 = Date.now();
    const isFlashBucket = decision.bucket.startsWith("flash");
    const attemptTimeoutMs = isFlashBucket ? 45000 : 28000;

    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: decision.model,
          input: opts.prompt,
          system_instruction: opts.systemInstruction,
          store: false,
          ...(isFlashBucket ? { generation_config: { thinking_level: "low" } } : {}),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: opts.schema,
          },
        }),
        attemptTimeoutMs,
        `Gemini ${decision.model}`
      );

      const latencyMs = Date.now() - t0;
      const rawText = interaction.output_text?.trim() || "";
      const parsed = JSON.parse(rawText) as T;

      const usage = (interaction as unknown as {
        usage?: {
          total_input_tokens?: number;
          total_output_tokens?: number;
          total_tokens?: number;
        };
      }).usage;
      const inputTokens = usage?.total_input_tokens ?? Math.ceil(opts.prompt.length / 4);
      const outputTokens = usage?.total_output_tokens ?? Math.ceil(rawText.length / 4);
      const totalTokens = usage?.total_tokens ?? inputTokens + outputTokens;

      opts.budgetState.counter = applyBudgetIncrement(opts.budgetState.counter, decision.bucket);
      if (decision.bucket === "flashPrimary" || decision.bucket === "flashFallback") {
        opts.budgetState.runFlashCallsUsed += 1;
      } else {
        opts.budgetState.runLiteCallsUsed += 1;
      }
      await saveBudgetCounter(opts.budgetState.counter);

      const wasFallback =
        decision.fallbackUsed || attempt > 0 || opts.budgetState.failedModels.length > 0;

      await logLlmCall({
        timestamp: new Date().toISOString(),
        route: opts.route,
        stage: opts.stage,
        model: decision.model,
        fallbackUsed: wasFallback,
        inputTokens,
        outputTokens,
        totalTokens,
        latencyMs,
        status: wasFallback ? "fallback_ok" : "ok",
        ...(lastError ? { errorMessage: `Recovered after: ${lastError.slice(0, 220)}` } : {}),
      });

      return {
        ok: true,
        data: parsed,
        modelUsed: decision.model,
        fallbackUsed: wasFallback,
      };
    } catch (err) {
      const latencyMs = Date.now() - t0;
      lastError = err instanceof Error ? err.message : String(err);

      // Cool down Flash buckets on timeout/503/429 (keep Lite buckets always available as final fallback)
      const isFlashFailure = decision.bucket === "flashPrimary" || decision.bucket === "flashFallback";
      if (
        isFlashFailure &&
        /503|429|timed out|high demand|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(lastError)
      ) {
        if (!opts.budgetState.failedModels.includes(decision.model)) {
          opts.budgetState.failedModels.push(decision.model);
        }
        const isDailyQuota = /per day|daily|RPD/i.test(lastError);
        modelCooldownUntil.set(
          decision.model,
          Date.now() + (isDailyQuota ? DAILY_QUOTA_COOLDOWN_MS : OVERLOAD_COOLDOWN_MS)
        );
      }

      await logLlmCall({
        timestamp: new Date().toISOString(),
        route: opts.route,
        stage: opts.stage,
        model: decision.model,
        fallbackUsed: attempt > 0,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        latencyMs,
        status: "error",
        errorMessage: lastError.slice(0, 450),
      });

      // Transient 503/429/500 or schema parse glitch: cascade to next fallback bucket
      opts.budgetState.fallbackNotices.push(
        `${decision.model} failed (${lastError.slice(0, 90)}); routed to fallback bucket.`
      );
    }
  }

  return {
    ok: false,
    modelUsed: triedModels[triedModels.length - 1] ?? MODELS.LITE_FALLBACK,
    fallbackUsed: true,
    error: lastError || "All Gemini model buckets failed.",
  };
}

export async function embedTextsBatch(params: {
  texts: string[];
  route: string;
  stage: string;
  budgetState: RunBudgetState;
}): Promise<{ vectors: number[][]; modelUsed: string; usedLexicalFallback: boolean }> {
  const ai = getGeminiClient();
  if (!ai || params.texts.length === 0) {
    return {
      vectors: params.texts.map((t) => buildDeterministicBagVector(t)),
      modelUsed: "deterministic-lexical-fallback",
      usedLexicalFallback: true,
    };
  }

  const modelsToTry = [MODELS.EMBED_PRIMARY, MODELS.EMBED_FALLBACK];

  for (const embedModel of modelsToTry) {
    const t0 = Date.now();
    try {
      const res = await withTimeout(
        ai.models.embedContent({
          model: embedModel,
          contents: params.texts.map((t) => t.slice(0, 2000)),
        }),
        15000,
        `Gemini embed ${embedModel}`
      );
      const embeddings = res.embeddings ?? [];
      if (embeddings.length === params.texts.length && embeddings[0]?.values?.length) {
        const latencyMs = Date.now() - t0;
        optsIncrementEmbed(params.budgetState);
        await saveBudgetCounter(params.budgetState.counter);
        await logLlmCall({
          timestamp: new Date().toISOString(),
          route: params.route,
          stage: params.stage,
          model: embedModel,
          fallbackUsed: embedModel !== MODELS.EMBED_PRIMARY,
          inputTokens: Math.ceil(params.texts.join(" ").length / 4),
          outputTokens: 0,
          totalTokens: Math.ceil(params.texts.join(" ").length / 4),
          latencyMs,
          status: embedModel === MODELS.EMBED_PRIMARY ? "ok" : "fallback_ok",
        });
        return {
          vectors: embeddings.map((e) => e.values ?? []),
          modelUsed: embedModel,
          usedLexicalFallback: false,
        };
      }
    } catch (err) {
      const latencyMs = Date.now() - t0;
      const msg = err instanceof Error ? err.message : String(err);
      await logLlmCall({
        timestamp: new Date().toISOString(),
        route: params.route,
        stage: params.stage,
        model: embedModel,
        fallbackUsed: embedModel !== MODELS.EMBED_PRIMARY,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        latencyMs,
        status: "error",
        errorMessage: msg.slice(0, 400),
      });
    }
  }

  return {
    vectors: params.texts.map((t) => buildDeterministicBagVector(t)),
    modelUsed: "deterministic-lexical-fallback",
    usedLexicalFallback: true,
  };
}

function optsIncrementEmbed(state: RunBudgetState): void {
  state.counter = applyBudgetIncrement(state.counter, "embed");
  state.runEmbedCallsUsed += 1;
}
