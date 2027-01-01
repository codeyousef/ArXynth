import Link from "next/link";
import { ArrowLeft, Compass, ExternalLink } from "lucide-react";
import { findPrecomputedComboById } from "@/lib/demoData";
import { getDomainConfig } from "@/lib/domains";
import { getComboById } from "@/lib/server/firestoreRepo";
import { isSafeExternalPaperUrl } from "@/lib/citations";
import { ComboPermalinkClient } from "@/components/ComboPermalinkClient";

export const dynamic = "force-dynamic";

export default async function ComboPermalinkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const firestoreCombo = await getComboById(id);
  const precomputed = findPrecomputedComboById(id);
  const combo = firestoreCombo
    ? {
        ...firestoreCombo,
        paperAPublishedDate:
          firestoreCombo.paperAPublishedDate ?? precomputed?.combo.paperAPublishedDate,
        paperBPublishedDate:
          firestoreCombo.paperBPublishedDate ?? precomputed?.combo.paperBPublishedDate,
      }
    : precomputed?.combo || null;
  const ideaPrompt = precomputed?.presetPrompt;
  const paperAUrlSafe = isSafeExternalPaperUrl(combo?.paperAUrl) ? combo?.paperAUrl : null;
  const paperBUrlSafe = isSafeExternalPaperUrl(combo?.paperBUrl) ? combo?.paperBUrl : null;

  return (
    <div className="min-h-screen bg-[#07090F] text-[#F2F4F8]">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07090F]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-[#9DA7B8] transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to ArXynth Workspace
          </Link>
          <div className="flex items-center gap-2 text-xs text-[#9DA7B8]">
            <Compass className="h-3.5 w-3.5 text-[#C82838]" />
            <span className="font-mono uppercase tracking-wider">Shareable Combo Permalink</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {!combo ? (
          <div className="rounded-lg border border-white/10 bg-[#0E1320] p-8 text-center">
            <h1 className="text-lg font-semibold text-white">Combination Not Found</h1>
            <p className="mt-2 text-sm text-[#9DA7B8]">
              No combination with ID <span className="font-mono text-white">{id}</span> exists in
              Firestore or the precomputed hero library.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#C82838] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#A61C2B]"
            >
              Return to ArXynth
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[#9DA7B8]">
                  <span>ID: {combo.id}</span>
                  {combo.domain && (
                    <span className="rounded border border-[#2C4B78] bg-[#152540] px-2 py-0.5 text-[#B4C8E8]">
                      {getDomainConfig(combo.domain).label}
                    </span>
                  )}
                  {combo.isCrossDomain && (
                    <span className="rounded border border-[#C82838]/60 bg-[#3B1219] px-2 py-0.5 text-[#F6B4BC]">
                      Cross-Domain: {combo.crossDomainJumpLabel}
                    </span>
                  )}
                </div>
                {ideaPrompt && (
                  <p className="mt-2 text-xs text-[#9DA7B8]">
                    Target Idea: <span className="text-white">{ideaPrompt}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs">
                {paperAUrlSafe && (
                  <a
                    href={paperAUrlSafe}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#9CB8E4] hover:underline"
                  >
                    Paper A{combo.paperAPublishedDate ? ` (${combo.paperAPublishedDate})` : ""}{" "}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {paperBUrlSafe && (
                  <a
                    href={paperBUrlSafe}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#9CB8E4] hover:underline"
                  >
                    Paper B{combo.paperBPublishedDate ? ` (${combo.paperBPublishedDate})` : ""}{" "}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>

            <ComboPermalinkClient combo={combo} ideaPrompt={ideaPrompt} />

            <footer className="border-t border-white/10 pt-4 text-[11px] text-[#778296]">
              ArXynth (not affiliated with arXiv) — Cross-Paper &amp; Cross-Domain AI Research
              Combiner. Thank you to arXiv for use of its open access interoperability.
            </footer>
          </div>
        )}
      </main>
    </div>
  );
}
