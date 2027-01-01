import Link from "next/link";
import {
  Cpu,
  Database,
  ExternalLink,
  Layers,
  ShieldCheck,
  Timer,
} from "lucide-react";
import TopNav from "@/components/TopNav";
import { BUDGET_LIMITS, MODELS } from "@/lib/budget";
import { AI_DOMAINS } from "@/lib/domains";
import { getTodayBudgetCounter } from "@/lib/server/firestoreRepo";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const budget = await getTodayBudgetCounter();

  return (
    <div className="min-h-screen flex flex-col bg-[#07090F] text-slate-100">
      <TopNav activeTab="about" />

      <main className="flex-1 mx-auto w-full max-w-[1360px] px-6 py-10 space-y-10">
        {/* Hero / Scope Overview */}
        <section className="space-y-4 border-b border-[#1E2942] pb-8">
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#60A5FA]">
            <span>Judge Reference &amp; Architecture</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400">No login required</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400">Gemini API New Year Hackathon</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            About Ar<span className="text-[#DC2626]">X</span>ynth
          </h1>

          <p className="max-w-3xl text-sm sm:text-base text-slate-300 leading-relaxed">
            ArXynth turns a researcher&apos;s free-text AI idea into targeted multi-source paper
            retrieval, pairs mechanism(A) against stated limitation(B) across disjoint papers and
            domains, runs a separate adversarial review and prior-art check, and watches newly
            published arXiv papers to classify what strengthens, kills, or already accomplishes
            saved leads.
          </p>

          <div className="rounded-md border border-[#1E2942] bg-[#0D1322] px-4 py-3 text-xs text-slate-300 max-w-3xl">
            <strong className="text-white">Independence &amp; Attribution Notice:</strong> ArXynth
            is an independent open-source application and is{" "}
            <strong className="text-slate-100">not affiliated with, endorsed by, or sponsored by arXiv or Cornell University</strong>.
            Thank you to arXiv for use of its open access interoperability. All paper metadata and
            abstracts link directly back to their original arXiv, Semantic Scholar, and OpenAlex
            source records.
          </div>
        </section>

        {/* Section 1: Gemini API Runtime Usage & Pacific Budget */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Gemini API Runtime Architecture &amp; Quota Guardrails
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                All Gemini calls execute strictly server-side via <code className="font-mono text-slate-200">@google/genai</code> using <code className="font-mono text-slate-200">process.env.GEMINI_API_KEY</code> and are logged to Firestore (<code className="font-mono text-slate-200">llm_call_logs</code>).
              </p>
            </div>
            <Link
              href="/logs"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#60A5FA] hover:underline"
            >
              Inspect live /logs table
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto rounded-md border border-[#1E2942] bg-[#0D1322]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1E2942] bg-[#090D18] font-mono text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Pipeline Role</th>
                  <th className="px-4 py-3 font-medium">Primary Model</th>
                  <th className="px-4 py-3 font-medium">Automatic Fallback</th>
                  <th className="px-4 py-3 font-medium">Pacific Reserve Cap</th>
                  <th className="px-4 py-3 font-medium">Today ({budget.datePacific})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2942] text-slate-200">
                <tr>
                  <td className="px-4 py-3 font-medium text-white">
                    Bulk Query Expansion, v2 Facets (10/call), Watch Classification
                  </td>
                  <td className="px-4 py-3 font-mono text-[#60A5FA]">{MODELS.LITE_PRIMARY}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">{MODELS.LITE_FALLBACK}</td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-300">
                    {BUDGET_LIMITS.LITE_PRIMARY_DAILY_RESERVE} +{" "}
                    {BUDGET_LIMITS.LITE_FALLBACK_DAILY_RESERVE} RPD
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-100">
                    {budget.litePrimaryUsed}/{BUDGET_LIMITS.LITE_PRIMARY_DAILY_RESERVE} · fb{" "}
                    {budget.liteFallbackUsed}/{BUDGET_LIMITS.LITE_FALLBACK_DAILY_RESERVE}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-white">
                    Top-3 Combination Synthesis &amp; Separate Adversarial Review
                  </td>
                  <td className="px-4 py-3 font-mono text-[#60A5FA]">{MODELS.FLASH_PRIMARY}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {MODELS.FLASH_FALLBACK} → Flash-Lite (labeled)
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-300">
                    {BUDGET_LIMITS.FLASH_PRIMARY_DAILY_RESERVE} +{" "}
                    {BUDGET_LIMITS.FLASH_FALLBACK_DAILY_RESERVE} RPD · max{" "}
                    {BUDGET_LIMITS.PER_RUN_FLASH_HARD_CAP}/run
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-100">
                    {budget.flashPrimaryUsed}/{BUDGET_LIMITS.FLASH_PRIMARY_DAILY_RESERVE} · fb{" "}
                    {budget.flashFallbackUsed}/{BUDGET_LIMITS.FLASH_FALLBACK_DAILY_RESERVE}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-white">
                    Dual-Space Embeddings (Whole Paper, Mechanism, Limitation)
                  </td>
                  <td className="px-4 py-3 font-mono text-[#60A5FA]">{MODELS.EMBED_PRIMARY}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {MODELS.EMBED_FALLBACK} → lexical bag
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">3072-d batch vectors</td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-100">
                    {budget.embedCallsUsed} calls
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="text-xs text-slate-400">
            Explicit policy: <code className="font-mono text-slate-200">gemini-2.5-flash-lite</code>{" "}
            is never used (20 RPD limit). Precomputed hero presets render instantly with a{" "}
            <span className="font-mono text-slate-200">Cached Hero Run</span> badge while the
            primary <span className="font-mono text-slate-200">Run Live Pipeline</span> button
            executes live Gemini calls and writes every interaction to Firestore.
          </p>
        </section>

        {/* Section 2: Google-First System Architecture */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-white">
            Google-First System Architecture
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[#60A5FA]">
                <Cpu className="h-4 w-4 shrink-0" />
                <span>Server Runtime</span>
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                Next.js App Router + Streaming NDJSON
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                All LLM orchestration runs inside server API routes with NDJSON progress events and
                5-second keepalive heartbeats so long multi-source runs never hit gateway timeouts.
              </p>
            </div>

            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[#60A5FA]">
                <Layers className="h-4 w-4 shrink-0" />
                <span>Multi-Source Retrieval</span>
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                arXiv + Semantic Scholar + OpenAlex
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Targets 40–80 papers per run with a strict 1 req / 3s server-side arXiv polite
                queue, DOI/arXiv/S2/title deduplication, and visible per-source fallback labels on
                rate limits (429).
              </p>
            </div>

            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[#60A5FA]">
                <Database className="h-4 w-4 shrink-0" />
                <span>Firebase Firestore</span>
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                7 Collections + Strict Rules
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Persists <code className="font-mono">ideas</code>, <code className="font-mono">papers</code>{" "}
                (v2 facets + 7-day staleness TTL), <code className="font-mono">combos</code>,{" "}
                <code className="font-mono">watches</code>, <code className="font-mono">alerts</code>,{" "}
                <code className="font-mono">llm_call_logs</code>, and{" "}
                <code className="font-mono">budget_counters</code> with schema-validated Firestore rules.
              </p>
            </div>

            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[#60A5FA]">
                <Timer className="h-4 w-4 shrink-0" />
                <span>Continuous Watch</span>
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                GitHub Actions Cron + Simulator
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Daily scheduled workflow triggers <code className="font-mono">POST /api/cron/check-watches</code>{" "}
                with Bearer <code className="font-mono">CRON_SECRET</code> auth, supplemented by
                one-click manual checks and live arrival classification in the UI.
              </p>
            </div>
          </div>
        </section>

        {/* Section 3: 12-Domain AI Taxonomy */}
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              12-Domain AI Taxonomy &amp; Goldilocks Bands
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Each domain defines tunable whole-paper cosine bounds, arXiv categories, and
              cross-domain bridge pairings that earn a non-gate rubric bonus without bypassing hard
              triviality or citation gates.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {Object.values(AI_DOMAINS).map((dom) => (
              <div
                key={dom.id}
                className="rounded-md border border-[#1E2942] bg-[#0D1322] px-4 py-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{dom.label}</span>
                  <span className="text-[11px] font-mono text-[#60A5FA] tabular-nums">
                    [{dom.goldilocksMin.toFixed(2)}, {dom.goldilocksMax.toFixed(2)}]
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 truncate">
                  {dom.arxivCategories.join(", ")}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: Scientific Integrity & Known Limits */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#F87171]" />
            <h2 className="font-display text-xl font-bold text-white">
              Scientific Integrity &amp; Known Limits
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-300">
            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Epistemic Guardrails
              </h3>
              <ul className="space-y-1.5 list-disc pl-4 leading-relaxed">
                <li>
                  ArXynth never asserts an idea is proven unprecedented. Every lead states{" "}
                  <code className="font-mono text-slate-100">
                    &quot;No prior art found in searched sources as of &lt;date&gt;&quot;
                  </code>{" "}
                  paired with an explicit residual risk rating.
                </li>
                <li>
                  Every shipped lead must clear 5 deterministic hard gates and score above{" "}
                  <strong className="text-white">65/100</strong>; killed pairs remain inspectable in
                  the ledger with exact rejection reasons.
                </li>
                <li>
                  Adversary citation IDs are validated strictly against the retrieved paper pool;
                  unvalidated or malformed IDs are suppressed and never rendered.
                </li>
              </ul>
            </div>

            <div className="rounded-md border border-[#1E2942] bg-[#0D1322] p-5 space-y-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Documented Operational Limits
              </h3>
              <ul className="space-y-1.5 list-disc pl-4 leading-relaxed">
                <li>
                  <strong className="text-slate-100">Abstract-level evidence:</strong> Current v2
                  facet extraction parses public titles and abstracts (with character offsets) rather
                  than full PDF appendices or private preprints.
                </li>
                <li>
                  <strong className="text-slate-100">External API throttling:</strong> Unauthenticated
                  Semantic Scholar or OpenAlex calls can return HTTP 429; ArXynth surfaces source
                  badges transparently and continues cleanly via arXiv + remaining sources.
                </li>
                <li>
                  <strong className="text-slate-100">Daily quota ceilings:</strong> Synthesis Flash
                  buckets enforce Pacific-time reserve ceilings; when exhausted or transiently
                  overloaded, calls cascade to Flash-Lite with an explicit model badge on every card.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1E2942] bg-[#07090F]">
        <div className="mx-auto max-w-[1360px] px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
          <p>
            ArXynth (not affiliated with arXiv) — Thank you to arXiv for use of its open access
            interoperability.
          </p>
          <div className="flex items-center gap-4 shrink-0">
            <Link href="/" className="hover:text-white transition-colors">
              Workspace
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/logs" className="hover:text-white transition-colors">
              Judge Logs (/logs)
            </Link>
            <span aria-hidden="true">·</span>
            <a href="/api/health" className="hover:text-white transition-colors font-mono">
              /api/health
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
