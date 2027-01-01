import { NextResponse } from "next/server";
import { getTodayBudgetCounter, listLlmCallLogs } from "@/lib/server/firestoreRepo";
import { BUDGET_LIMITS, MODELS } from "@/lib/budget";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [logs, budget] = await Promise.all([
      listLlmCallLogs(100),
      getTodayBudgetCounter(),
    ]);

    return NextResponse.json({
      logs,
      budget,
      limits: BUDGET_LIMITS,
      models: MODELS,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message, logs: [] }, { status: 500 });
  }
}
