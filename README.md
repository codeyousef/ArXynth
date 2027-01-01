# ArXynth

**Idea → targeted multi-source AI paper search → cross-paper & cross-domain combinations authors missed → continuous new-paper watch.**

Built for the **Gemini API New Year Virtual Hackathon** (Science & Discovery track). No login wall for judges, live runtime Gemini API verification on `/logs`, and Firebase Firestore persistence.

---

## What ArXynth Does (and Does Not Do)

ArXynth is **not** a daily paper feed, generic literature search, or autonomous AI scientist. Starting from a researcher's free-text idea across **12 AI domains** (`LLMs`, `Agents`, `Video`, `Music & Audio`, `3D`, `Image`, `Speech`, `AI Systems`, `GenAI`, `Multimodal`, `Robotics`, `Training & Evals`), ArXynth:

1. **Auto-detects the target AI domain** (with 1-click user override) and expands the idea into 4–6 concise domain + cross-domain bridge queries via Gemini Flash-Lite.
2. **Retrieves 40–80 papers** across **arXiv** (strict server-side 1 req / 3s polite queue), **Semantic Scholar**, and **OpenAlex** (with visible per-source status and graceful 429 fallback), deduplicating by **DOI → arXiv ID → Semantic Scholar ID → normalized title** and ranking by domain fit, recency, citations, and code availability.
3. **Extracts v2 structured facets** in batches of 10 with verbatim mechanism & limitation quotes + exact character offsets, cached in Firestore (`papers`) by canonical paper ID + `facetSchemaVersion: "v2"` with a 7-day staleness policy.
4. **Pairs mechanism(A) → limitation(B)** using separate whole-paper, mechanism, and limitation embeddings (`gemini-embedding-001`), enforcing each domain's tunable **Goldilocks similarity band**, citation disjointness, and author disjointness—while surfacing **Cross-Domain Jumps** (e.g., `AI Systems → LLMs`, `AI Systems → Agents`, `Music/Audio → Video`, `Video → 3D`) with a non-gate rubric bonus and dedicated UI badge.
5. **Synthesizes & Adversarially Vets** top-3 pairs using a **separate adversarial reviewer** strictly restricted to retrieved paper IDs (hallucinated IDs are discarded and retried once), runs novelty co-occurrence fingerprint searches, applies **5 deterministic hard gates** + `/100` rubric, and ships at most **3 leads scoring > 65/100** (killing trivial or untestable pairs visibly).
6. **Monitors saved leads via Watch v2**: watches grouped by domain with pause/unsubscribe & delete controls, daily GitHub Actions cron (`POST /api/cron/check-watches`), manual run button, and live new-paper arrival simulator classifying papers as `strengthens`, `kills`, `already-done`, or `irrelevant`.

> **Epistemic Discipline:** ArXynth never claims "novel" or "discovery." Every lead states `"No prior art found in searched sources as of <date>"` alongside explicit residual prior-art risk and a `<= 1 day` falsifiable test with numeric kill criteria.

---

## Judge Verification Routes (No Login Required)

- **`/`** — Interactive Workspace with 8 runnable AI domain presets (labeled `Cached Hero Run` vs. live Gemini execution), Watch v2 tab, and 4-domain historical Backtests tab.
- **`/about`** — Gemini runtime model routing, live Pacific daily reserve counters, Google-first architecture overview, 12-domain Goldilocks bands, and documented scientific limits.
- **`/logs`** — Live append-only Firestore `llm_call_logs` audit table showing real Gemini API calls (`timestamp`, `route`, `stage`, `model`, `fallbackUsed`, `tokens`, `latencyMs`, `status`).
- **`/api/health`** — JSON health check confirming Gemini key configuration, Firestore connectivity, arXiv reachability, and server `CRON_SECRET` status.
- **`/combos/[id]`** — Shareable combination permalink with verbatim quotes, dates, score breakdowns, adversary audit, and Markdown export.
- **`SUBMISSION.md`** — Complete hackathon submission packet (title, tagline, description, 150–300 word Gemini usage summary, 90s demo script, timed video shot list, screenshots list, and eligibility checklist).

---

## Architecture & Gemini Model Routing

All Gemini calls execute **server-side only** via `@google/genai` using `process.env.GEMINI_API_KEY`, logged immutably to Firestore `llm_call_logs` (inspectable live at `/logs`) and governed by Pacific-time daily reserve counters in `budget_counters`:

| Role | Primary Model | Daily Quota / Reserve | Automatic Fallback |
| :--- | :--- | :--- | :--- |
| Bulk queries, v2 Facets (10/call), Watch classification | `gemini-3.5-flash-lite` | 15 RPM · 500 RPD (reserve 450) | `gemini-3.1-flash-lite` (500 RPD, reserve 450) |
| Combination synthesis & Separate adversary | `gemini-3.8-flash` | 5 RPM · 20 RPD (reserve 18) | `gemini-3.6-flash` (20 RPD) → Flash-Lite buckets (labeled in UI) |
| Whole-paper, Mechanism & Limitation embeddings | `gemini-embedding-001` | Batch embeddings (3072-d) | `gemini-embedding-2` |

- **Hard cap:** Maximum **6 Flash calls per live run** (3 synthesis + 3 separate adversary).
- **Explicitly banned:** `gemini-2.5-flash-lite` is never used (20 RPD limit).
- **Streaming resilience:** `POST /api/pipeline/run?stream=1` emits NDJSON progress events + 5-second keepalive heartbeats to eliminate gateway timeouts.

---

## Firestore Collections (`firestore.rules`)

1. `ideas` — Idea runs, domain, constraints, expanded queries, source status, and funnel metrics keyed by idea hash.
2. `papers` — Canonical papers cached by ID (`doi`, `arxivId`, `s2PaperId`, `openAlexId`, `codeUrl`, `license`) with v2 facets + quote offsets + 7-day staleness TTL.
3. `combos` — Synthesized combinations (both `shipped` and `killed`), cross-domain jump metadata, pair score breakdowns, rubric scores, adversary reports, and novelty checks. Accessible via shareable permalinks at `/combos/[id]`.
4. `watches` — Saved domain-tagged watch fingerprints supporting pause/unsubscribe (`PATCH /api/watches/[id]`) and deletion (`DELETE /api/watches/[id]`).
5. `alerts` — Classified `strengthens` / `kills` / `already-done` / `irrelevant` alerts with verbatim quotes.
6. `llm_call_logs` — Append-only judge verification log (`timestamp`, `route`, `stage`, `model`, `fallbackUsed`, `tokens`, `latencyMs`, `status`).
7. `budget_counters` — Pacific-time daily API usage counters.

---

## Environment Variables & Cron Setup

See `.env.example`:
- `GEMINI_API_KEY` — Automatically injected by AI Studio Secrets (server-side only).
- `CRON_SECRET` — Shared Bearer token authorizing `POST /api/cron/check-watches`.
- `OPENALEX_API_KEY` / `OPENALEX_MAILTO` — Recommended for higher OpenAlex throughput.
- `SEMANTIC_SCHOLAR_API_KEY` — Optional (falls back gracefully to arXiv + OpenAlex on 429).

### Daily Watch Cron (GitHub Actions)
Configure repository secrets `APP_URL` and `CRON_SECRET` in GitHub; `.github/workflows/daily-watch-cron.yml` runs daily and calls:
```bash
curl -fsS -X POST "$APP_URL/api/cron/check-watches" \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"offset":0,"maxWatches":2}'
```

---

## 90-Second Multi-Domain Hackathon Demo Script

1. **0:00–0:20 — LLM Idea & Domain Auto-Detection (`Workspace`)**:
   Open ArXynth. Note the **8 runnable domain presets** across AI (LLMs, Agents, Video, Music/Audio, 3D, Image, Speech, AI Systems). Start on **LLMs: Long-Context Reasoning** (`cheaper long-context reasoning without quality loss`). Point out the live auto-detected domain badge, tunable Goldilocks band (`0.34–0.74`), `Cross-Domain Jumps: ON`, and the 5-stage funnel showing both shipped and killed leads.
2. **0:20–0:40 — Cross-Domain Combo & Evidence Grounding**:
   Highlight the **Cross-Domain Jump** badge (`AI Systems → LLMs`: *PagedAttention + StreamingLLM*), side-by-side verbatim evidence quotes with abstract character offsets, explicit **Pair Score Breakdown**, and `<= 1 day` decisive test with numeric kill criteria. Click **Share Link** to show `/combos/[id]` permalink support.
3. **0:40–0:55 — Novelty Drawer & Live Run**:
   Click **Inspect Novelty & Adversary** to display co-occurrence searches, citation overlap check, validated retrieved-pool citations, and honest residual risk (`"No prior art found in searched sources as of ..."`). Click **Run Live Gemini Pipeline** (or switch to `/logs`) to verify real-time Gemini API calls logged in Firestore.
4. **0:55–1:15 — Watch v2 & Live Arrival Classification (`Watch`)**:
   Open the **Watch** tab. Show saved watches grouped by AI domain with **Unsubscribe / Pause** and **Delete** controls. Select a simulated arriving paper (e.g., *MemGPT* or *FlashInfer*) and click **Simulate New Paper Arrival** — watch Gemini Flash-Lite classify it live (`already-done` / `strengthens` / `kills`) with a verbatim quote.
5. **1:15–1:30 — Multi-Domain Rediscovery Backtests (`Backtests`)**:
   Open **Backtests** and toggle across the **4 verified real-arXiv domain holdouts** (**LLMs/Agents — MemGPT**, **Video — AnimateDiff**, **Music/Audio — MusicGen**, **3D — DreamGaussian**). Flip from **Cutoff (Hidden)** to **Unhide (Already-Done)** to prove both recall and novelty precision on real historical dates.

---

## Attribution & Non-Affiliation

ArXynth is an independent research tool and is **not affiliated with, endorsed by, or sponsored by arXiv or Cornell University**. Thank you to **arXiv** for use of its open access interoperability. Paper metadata and abstracts are retrieved from arXiv, Semantic Scholar, and OpenAlex with direct attribution links back to the original source records.
