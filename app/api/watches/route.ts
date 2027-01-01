import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  listAlerts,
  listWatches,
  sanitizeFirestoreId,
  saveWatch,
} from "@/lib/server/firestoreRepo";
import type { WatchRecord } from "@/lib/types";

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

const CreateWatchSchema = z.object({
  ideaId: z.string().min(1).max(128),
  domain: AI_DOMAIN_ENUM.optional(),
  label: z.string().min(2).max(200),
  queries: z.array(z.string().min(2).max(200)).min(1).max(20),
  comboIds: z.array(z.string().min(1).max(128)).min(1).max(20),
  fingerprints: z
    .array(
      z.object({
        comboId: z.string().min(1).max(128),
        comboTitle: z.string().min(2).max(300),
        paperAId: z.string().min(1).max(128),
        paperBId: z.string().min(1).max(128),
        mechanismTerms: z.array(z.string().max(120)).max(10),
        limitationTerms: z.array(z.string().max(120)).max(10),
        hypothesisSummary: z.string().min(5).max(800),
      })
    )
    .max(20),
});

export async function GET() {
  const [watches, alerts] = await Promise.all([listWatches(40), listAlerts(40)]);
  return NextResponse.json({ watches, alerts });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateWatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid watch payload." },
        { status: 400 }
      );
    }

    const watch: WatchRecord = {
      id: sanitizeFirestoreId(`watch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
      ideaId: sanitizeFirestoreId(parsed.data.ideaId),
      domain: parsed.data.domain,
      label: parsed.data.label,
      queries: parsed.data.queries,
      comboIds: parsed.data.comboIds.map((c) => sanitizeFirestoreId(c)),
      fingerprints: parsed.data.fingerprints,
      active: true,
      createdAt: new Date().toISOString(),
    };

    const saved = await saveWatch(watch);
    return NextResponse.json({ watch: saved }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
