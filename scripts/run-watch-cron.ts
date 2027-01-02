import { runWatchBatchCheck } from "../lib/server/watchEngine";

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error("GEMINI_API_KEY environment variable is required to run watch checks directly.");
    process.exit(1);
  }

  let offset = 0;
  const maxSlices = 5;
  const maxWatches = 2;

  for (let slice = 0; slice < maxSlices; slice++) {
    console.log(`[ArXynth Watch Cron] Running direct slice ${slice} (offset=${offset})...`);
    const summary = await runWatchBatchCheck({
      route: "github-actions/daily-watch-cron",
      offset,
      maxWatches,
    });
    console.log("[ArXynth Watch Cron] Slice summary:", JSON.stringify(summary));

    if (summary.nextOffset === null) {
      console.log("[ArXynth Watch Cron] All active watches checked.");
      break;
    }

    offset = summary.nextOffset;
    await new Promise((r) => setTimeout(r, 3200));
  }

  process.exit(0);
}

main().catch((err) => {
  console.error("[ArXynth Watch Cron] Fatal error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
