import ResearchCombinerApp from "@/components/ResearchCombinerApp";
import type { WorkspaceTab } from "@/components/TopNav";
import { PRESETS, SIMULATED_ARRIVALS, VERIFIED_BACKTESTS } from "@/lib/demoData";
import { getTodayBudgetCounter, listAlerts, listWatches } from "@/lib/server/firestoreRepo";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const initialTab: WorkspaceTab =
    params.tab === "watch" || params.tab === "backtest" ? params.tab : "workspace";

  const [watches, alerts, budget] = await Promise.all([
    listWatches(30),
    listAlerts(40),
    getTodayBudgetCounter(),
  ]);

  return (
    <ResearchCombinerApp
      presets={PRESETS}
      backtests={VERIFIED_BACKTESTS}
      simulatedArrivals={SIMULATED_ARRIVALS}
      initialWatches={watches}
      initialAlerts={alerts}
      initialBudget={budget}
      initialTab={initialTab}
    />
  );
}
