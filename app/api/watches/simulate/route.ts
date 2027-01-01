import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { classifyPaperAgainstFingerprint } from "@/lib/server/watchEngine";
import { initRunBudgetState } from "@/lib/server/geminiClient";
import { listAlerts } from "@/lib/server/firestoreRepo";

export const dynamic = "force-dynamic";

const AI_DOMAIN_ENUM = z.enum([
  "llms",
  "genai",
  "3d",
  "video",
  "music_audio",
  "image",
  "agents",
  "multimodal",
  "speech",
  "robotics",
  "ai_systems",
  "training_evals",
]);

const SimulateSchema = z.object({
  watchId: z.string().min(1).max(128),
  domain: AI_DOMAIN_ENUM.optional(),
  comboId: z.string().min(1).max(128),
  comboTitle: z.string().min(2).max(300),
  hypothesisSummary: z.string().min(5).max(1200),
  mechanismTerms: z.array(z.string().max(120)).max(10).default([]),
  limitationTerms: z.array(z.string().max(120)).max(10).default([]),
  paperId: z.string().min(1).max(128),
  paperTitle: z.string().min(3).max(500),
  paperUrl: z.string().url().max(500),
  abstract: z.string().min(20).max(4000),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SimulateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid simulation payload." },
        { status: 400 }
      );
    }

    const budgetState = await initRunBudgetState();
    const alert = await classifyPaperAgainstFingerprint({
      route: "/api/watches/simulate",
      watchId: parsed.data.watchId,
      domain: parsed.data.domain,
      fingerprint: {
        comboId: parsed.data.comboId,
        comboTitle: parsed.data.comboTitle,
        paperAId: "watched_a",
        paperBId: "watched_b",
        mechanismTerms: parsed.data.mechanismTerms,
        limitationTerms: parsed.data.limitationTerms,
        hypothesisSummary: parsed.data.hypothesisSummary,
      },
      paper: {
        paperId: parsed.data.paperId,
        paperTitle: parsed.data.paperTitle,
        paperUrl: parsed.data.paperUrl,
        abstract: parsed.data.abstract,
      },
      simulated: true,
      budgetState,
    });

    const alerts = await listAlerts(40);
    return NextResponse.json({ alert, alerts });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
