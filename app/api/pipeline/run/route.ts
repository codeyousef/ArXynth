import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runResearchPipeline } from "@/lib/server/pipeline";
import { getTodayBudgetCounter } from "@/lib/server/firestoreRepo";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const RunPipelineSchema = z.object({
  prompt: z
    .string()
    .min(5, "Please describe a 3D generation research idea (at least 5 characters).")
    .max(1000),
  presetKey: z.string().max(64).optional(),
  forceLive: z.boolean().optional(),
  constraints: z
    .object({
      datasetConstraint: z.string().max(200).optional().default(""),
      computeConstraint: z.string().max(200).optional().default(""),
      mustUse: z.string().max(200).optional().default(""),
      mustAvoid: z.string().max(200).optional().default(""),
    })
    .optional()
    .default({
      datasetConstraint: "",
      computeConstraint: "",
      mustUse: "",
      mustAvoid: "",
    }),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = RunPipelineSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid pipeline request." },
      { status: 400 }
    );
  }

  const wantStream = req.nextUrl.searchParams.get("stream") === "1";

  // NDJSON streaming mode with 5s keepalive heartbeats prevents reverse-proxy 504 HTML timeouts
  if (wantStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
          } catch {
            // Stream closed by client
          }
        };

        const heartbeat = setInterval(() => {
          send({ type: "heartbeat", ts: Date.now() });
        }, 5000);

        try {
          send({ type: "progress", message: "Starting live Gemini + arXiv pipeline..." });
          const result = await runResearchPipeline({
            prompt: parsed.data.prompt,
            presetKey: parsed.data.presetKey,
            constraints: parsed.data.constraints,
            forceLive: parsed.data.forceLive ?? true,
            onProgress: (message) => send({ type: "progress", message }),
          });
          const budget = await getTodayBudgetCounter();
          send({ type: "done", result, budget });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          send({ type: "error", error: message });
        } finally {
          clearInterval(heartbeat);
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }

  // Standard JSON response for non-streaming API / curl callers
  try {
    const result = await runResearchPipeline({
      prompt: parsed.data.prompt,
      presetKey: parsed.data.presetKey,
      constraints: parsed.data.constraints,
      forceLive: parsed.data.forceLive ?? true,
    });

    const budget = await getTodayBudgetCounter();
    return NextResponse.json({ result, budget });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
