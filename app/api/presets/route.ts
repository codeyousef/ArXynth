import { NextResponse } from "next/server";
import { PRESETS, SIMULATED_ARRIVALS, VERIFIED_BACKTEST } from "@/lib/demoData";
import { getTodayBudgetCounter, listAlerts, listWatches } from "@/lib/server/firestoreRepo";
import { BUDGET_LIMITS, MODELS } from "@/lib/budget";

export const dynamic = "force-dynamic";

export async function GET() {
  const [watches, alerts, budget] = await Promise.all([
    listWatches(25),
    listAlerts(30),
    getTodayBudgetCounter(),
  ]);

  return NextResponse.json({
    presets: PRESETS,
    backtest: VERIFIED_BACKTEST,
    simulatedArrivals: SIMULATED_ARRIVALS,
    watches,
    alerts,
    budget,
    limits: BUDGET_LIMITS,
    models: MODELS,
  });
}
