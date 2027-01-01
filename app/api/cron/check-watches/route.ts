import { NextRequest, NextResponse } from "next/server";
import { verifyCronBearerAuth } from "@/lib/cronAuth";
import { runWatchBatchCheck } from "@/lib/server/watchEngine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const authResult = verifyCronBearerAuth(
    req.headers.get("authorization"),
    process.env.CRON_SECRET
  );

  if (!authResult.authorized) {
    return NextResponse.json(
      { ok: false, error: authResult.reason },
      { status: authResult.statusCode }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      offset?: number;
      maxWatches?: number;
    };

    const summary = await runWatchBatchCheck({
      route: "/api/cron/check-watches",
      offset: typeof body.offset === "number" ? body.offset : 0,
      maxWatches: typeof body.maxWatches === "number" ? Math.min(3, Math.max(1, body.maxWatches)) : 2,
    });

    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
