import { NextResponse } from "next/server";
import { checkFirestoreHealth } from "@/lib/server/firestoreRepo";
import { checkArxivHealth } from "@/lib/server/paperSearch";

export const dynamic = "force-dynamic";

export async function GET() {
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

  const [firestoreConnected, arxivReachable] = await Promise.all([
    checkFirestoreHealth(),
    checkArxivHealth(),
  ]);

  // Booleans only — never expose secrets, keys, or host internals
  return NextResponse.json({
    ok: geminiConfigured && firestoreConnected && arxivReachable,
    geminiConfigured,
    firestoreConnected,
    arxivReachable,
    cronSecretConfigured,
    semanticScholarKeyConfigured,
    openAlexKeyConfigured,
  });
}
