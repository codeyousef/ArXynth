import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runWatchBatchCheck } from "@/lib/server/watchEngine";
import { listAlerts, listWatches } from "@/lib/server/firestoreRepo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ManualCheckSchema = z.object({
  watchId: z.string().max(128).optional(),
  offset: z.number().int().min(0).optional(),
  maxWatches: z.number().int().min(1).max(3).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = ManualCheckSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid watch check parameters." }, { status: 400 });
    }

    const summary = await runWatchBatchCheck({
      route: "/api/watches/check",
      watchId: parsed.data.watchId,
      offset: parsed.data.offset ?? 0,
      maxWatches: parsed.data.maxWatches ?? 2,
    });

    const [watches, alerts] = await Promise.all([listWatches(30), listAlerts(40)]);
    return NextResponse.json({ summary, watches, alerts });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
