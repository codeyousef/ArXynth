import JudgeLogsView from "@/components/JudgeLogsView";
import {
  checkFirestoreHealth,
  getTodayBudgetCounter,
  listLlmCallLogs,
} from "@/lib/server/firestoreRepo";
import { checkArxivHealth } from "@/lib/server/paperSearch";

export const dynamic = "force-dynamic";

export default async function LogsPage() {
  const [logs, budget, firestoreConnected, arxivReachable] = await Promise.all([
    listLlmCallLogs(100).catch(() => []),
    getTodayBudgetCounter(),
    checkFirestoreHealth(),
    checkArxivHealth(),
  ]);

  const geminiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
  );
  const cronSecretConfigured = Boolean(
    process.env.CRON_SECRET &&
      process.env.CRON_SECRET !== "CHANGE_ME_STRONG_CRON_SECRET" &&
      process.env.CRON_SECRET.trim().length >= 8
  );
  const semanticScholarKeyConfigured = Boolean(process.env.SEMANTIC_SCHOLAR_API_KEY?.trim());
  const openAlexKeyConfigured = Boolean(
    process.env.OPENALEX_API_KEY?.trim() || process.env.OPENALEX_MAILTO?.trim()
  );

  return (
    <JudgeLogsView
      initialLogs={logs}
      initialBudget={budget}
      initialHealth={{
        ok: geminiConfigured && firestoreConnected && arxivReachable,
        geminiConfigured,
        firestoreConnected,
        arxivReachable,
        cronSecretConfigured,
        semanticScholarKeyConfigured,
        openAlexKeyConfigured,
      }}
    />
  );
}
