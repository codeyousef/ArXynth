import { NextResponse } from "next/server";
import { PRESETS, SIMULATED_ARRIVALS, VERIFIED_BACKTEST, VERIFIED_BACKTESTS } from "@/lib/demoData";
import { DOMAIN_LIST } from "@/lib/domains";
import { getTodayBudgetCounter, listAlerts, listWatches } from "@/lib/server/firestoreRepo";
import { BUDGET_LIMITS, MODELS } from "@/lib/budget";

export const dynamic = "force-dynamic";

export async function GET() {
  const [watches, alerts, budget] = await Promise.all([
    listWatches(30),
    listAlerts(40),
    getTodayBudgetCounter(),
  ]);

  return NextResponse.json({
    presets: PRESETS,
    domains: DOMAIN_LIST,
    backtests: VERIFIED_BACKTESTS,
    backtest: VERIFIED_BACKTEST,
    simulatedArrivals: SIMULATED_ARRIVALS,
    watches,
    alerts,
    budget,
    limits: BUDGET_LIMITS,
    models: MODELS,
  });
}
