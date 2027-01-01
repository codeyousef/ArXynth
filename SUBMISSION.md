# ArXynth — Gemini API New Year Virtual Hackathon Submission Pack

> **Track:** Science & Discovery  
> **Deadline:** Monday, 2027-01-11 10:59 Asia/Riyadh  
> **Judging Weights:** Technical 40% · Impact 25% · Innovation 20% · Demo 15%  
> **Attribution & Independence:** ArXynth is an independent project and is **not affiliated with, endorsed by, or sponsored by arXiv or Cornell University**. Thank you to arXiv for use of its open access interoperability.

---

## 1. Title

**ArXynth**

---

## 2. Tagline

Turn an AI research idea into targeted cross-paper & cross-domain combinations authors missed—adversarially vetted with verbatim quotes, 1-day kill tests, and continuous new-paper watch.

---

## 3. Project Description

AI researchers face an asymmetric bottleneck: useful mechanisms often appear in an adjacent subfield (such as GPU memory management in AI Systems or discrete audio tokens in Music/Audio) months before anyone applies them to a bottleneck in LLMs, Agents, Video, or 3D generation. Traditional literature search returns long lists of papers to read manually, while unconstrained LLM brainstorming hallucinates citations and produces vague ideas without falsifiable tests.

**ArXynth** is a focused, non-overclaiming research combiner built across **12 AI domains** (LLMs, Agents, Video, Music & Audio, 3D, Image, Speech, AI Systems, GenAI, Multimodal, Robotics, and Training & Evals). Starting from any free-text research idea—or one of 8 runnable domain presets—ArXynth:

1. **Auto-detects the target AI domain** (with manual override) and expands the idea into 4–6 targeted domain and cross-domain bridge queries.
2. **Retrieves 40–80 real papers** across arXiv (strict 1 req / 3s polite queue), Semantic Scholar, and OpenAlex with visible per-source status badges and graceful 429 fallback, deduplicating by DOI → arXiv ID → S2 ID → normalized title.
3. **Extracts v2 structured facets** (mechanism, stated limitations, modality, compute, and verbatim abstract quotes with exact character offsets) cached in Firebase Firestore with a 7-day staleness policy.
4. **Pairs mechanism(A) → limitation(B)** via dual-space embeddings inside each domain's tunable Goldilocks similarity band, enforcing citation and author disjointness while surfacing **Cross-Domain Jumps** (for example, `AI Systems → LLMs` pairing *PagedAttention* with *StreamingLLM*).
5. **Synthesizes and adversarially vets** top-3 candidates in separate calls restricted strictly to retrieved paper IDs (unvalidated citations never render), runs co-occurrence prior-art fingerprint searches, applies 5 deterministic hard gates + a `/100` rubric, and ships at most 3 leads scoring > 65/100—always reporting `"No prior art found in searched sources as of <date>"` alongside explicit residual risk and a `<= 1 day` falsifiable test with numeric kill criteria.
6. **Monitors saved leads via Watch v2**: daily GitHub Actions cron (`POST /api/cron/check-watches`), manual watch execution, and an interactive new-paper arrival simulator that classifies incoming papers as `strengthens`, `kills`, `already-done`, or `irrelevant` with verbatim abstract evidence.

---

## 4. Gemini API Usage (150–300 Words)

<!-- GEMINI_USAGE_START -->
ArXynth integrates the Gemini API server-side via the official `@google/genai` TypeScript SDK across four distinct pipeline stages, keeping keys strictly off the client and logging every runtime call to Firebase Firestore (`llm_call_logs`, inspectable live at `/logs`).

1. **Query Expansion & v2 Facet Extraction (`gemini-3.5-flash-lite`, fallback `gemini-3.1-flash-lite`)**: Expands a researcher's free-text idea into targeted domain and cross-domain bridge queries, then extracts structured v2 paper facets—mechanism, stated limitations, modality, compute, and verbatim abstract quotes—in batches of 10 papers per call using strict JSON schemas.
2. **Dual-Space Semantic Pairing (`gemini-embedding-001`, fallback `gemini-embedding-2`)**: Embeds whole abstracts, extracted mechanisms, and stated limitations into 3072-dimensional vectors to identify Goldilocks-band mechanism-to-limitation pairs across disjoint papers and domains.
3. **Combination Synthesis & Separate Adversarial Review (`gemini-3.8-flash`, fallback `gemini-3.6-flash`)**: Synthesizes top-3 candidate hypotheses with `<= 1 day` falsifiable tests and numeric kill criteria, followed by a separate adversary call restricted strictly to retrieved paper IDs to attempt refutation. Flash usage is hard-capped at 6 calls per live run and governed by Pacific-time daily reserve counters.
4. **Continuous New-Paper Watch (`gemini-3.5-flash-lite`)**: Classifies newly arriving arXiv papers against saved lead fingerprints as `strengthens`, `kills`, `already-done`, or `irrelevant` with verbatim abstract evidence.
<!-- GEMINI_USAGE_END -->

---

## 5. 90-Second Demo Script (English)

- **0:00–0:15 (Hook & Workspace Scope):**  
  "Researchers don't need another paper feed—they need cross-domain mechanisms that solve a bottleneck in their subfield before anyone connects the dots. This is ArXynth, built with the Gemini API and Firebase Firestore across 12 AI domains—no login required."
- **0:15–0:35 (Idea to Cross-Domain Evidence):**  
  "Start with a free-text idea or one of 8 domain presets—here, *cheaper long-context reasoning without quality loss*. ArXynth auto-detects LLMs, applies a tunable Goldilocks similarity band, and tracks every paper through a 5-stage funnel, visibly showing both shipped and killed leads. Lead 01 is a **Cross-Domain Jump from AI Systems to LLMs**: pairing *PagedAttention* (2023-09-12) with *StreamingLLM* (2023-09-29). Every card shows verbatim quotes with exact abstract character offsets, paper dates, pair and rubric score breakdowns, inline prior-art fingerprint searches, and a `<= 1 day` test with numeric kill criteria."
- **0:35–0:50 (Adversarial Audit & Live Gemini Verification):**  
  "Click **Inspect Novelty & Adversary** to review the separate adversarial kill attempt—strictly restricted to retrieved paper IDs—and honest status wording: *No prior art found in searched sources as of date*. Click **Run Live Pipeline** or open **`/logs`** to inspect every real-time Gemini Flash-Lite, Embedding, and Flash call recorded in Firestore, alongside `/about` and `/api/health`."
- **0:50–1:12 (Watch v2 & Live Arrival Simulator):**  
  "Save any lead to **Watch**. Watches are grouped by domain with pause and delete controls, backed by a daily GitHub Actions cron job. Let's simulate an arriving arXiv paper right now: Gemini Flash-Lite classifies it live as `strengthens`, `kills`, or `already-done` with a verbatim abstract quote."
- **1:12–1:30 (Multi-Domain Historical Backtests & Close):**  
  "Finally, in **Backtests**, we test ArXynth on 4 real arXiv holdouts across Agents (*MemGPT*), Video (*AnimateDiff*), Music (*MusicGen*), and 3D (*DreamGaussian*). Toggle from **Cutoff (Hidden)** to **Unhide (Already-Done)** to verify both recall before publication and already-done detection after release. ArXynth: evidence-first research combinations, powered by Gemini."

---

## 6. Demo Video Shot List & English Subtitle Plan

- **Resolution & Format:** 1920×1080 (16:9), 30fps MP4, clean English voiceover + burned-in & uploaded `.srt` English captions (high-contrast white text on 75% black bar, bottom safe margin, <= 42 chars/line).

| Timestamp | Route / View | Exact UI Clicks & Actions | Visual Callout / Subtitle Cue |
| :--- | :--- | :--- | :--- |
| `0:00–0:15` | `/` (Workspace hero) | Load public URL (no login). Hover across the 8 domain preset buttons. | Show `ArXynth` header, 8 domain presets, `Cached Hero Run` label, and `Run Live Pipeline` CTA. |
| `0:15–0:35` | `/` (Funnel + Lead 01) | Scroll smoothly past 5-stage Funnel (toggle Killed Ledger briefly), stop on Lead 01 (`PagedAttention + StreamingLLM`). | Highlight `Cross-Domain Jump: AI Systems → LLMs`, paper dates `(2023-09-12)` / `(2023-09-29)`, verbatim quote offsets, inline Prior-Art strip, and Numeric Kill Criteria. |
| `0:35–0:45` | `/` (Novelty Drawer + Permalink) | Click **Inspect Novelty & Adversary**, scroll drawer, press `Esc`. Click **Share Link** or open `/combos/combo_llm_paged_sink_retrieval`. | Highlight validated retrieved-pool citation IDs, co-occurrence searches, and `"No prior art found in searched sources..."` statement. |
| `0:45–0:55` | `/logs` & `/about` | Click **Judge Logs** in top nav, show live `llm_call_logs` table + Pacific daily counters; quick glance at **About**. | Prove live server-side Gemini calls (`gemini-3.5-flash-lite`, `gemini-3.8-flash`, `gemini-embedding-001`) with latency & token counts. |
| `0:55–1:12` | `/` → `Watch` tab | Click **Watch** tab, select a simulated arriving paper, click **Simulate New Paper Arrival**, wait for live Gemini badge (`already-done` / `strengthens` / `kills`). | Show domain-grouped watch controls (`Pause`, `Delete`) and newly created alert card with verbatim quote. |
| `1:12–1:30` | `/` → `Backtests` tab | Click **Backtests** tab, click across **Agents (MemGPT)**, **Video (AnimateDiff)**, **Music (MusicGen)**, and **3D (DreamGaussian)**; toggle **Hide (Cutoff)** → **Unhide (Post-Release)**. | Show 4/4 verified real-arXiv rediscovery scores (`0.61–0.72`) and honest cutoff dates. |

---

## 7. Recommended Screenshots List

1. `01-workspace-hero.png` — `/` Desktop (1440×900): 8 AI domain presets, domain auto-detection, Goldilocks band badge, and 5-stage funnel.
2. `02-hero-cross-domain-card.png` — `/` Desktop: Lead 01 (*PagedAttention + StreamingLLM*) showing `Cross-Domain Jump: AI Systems → LLMs`, paper dates, verbatim quote offsets, rubric breakdown, and inline prior-art/validated-citations strip.
3. `03-novelty-adversary-drawer.png` — `/` Desktop: Open **Inspect Novelty & Adversary** drawer showing separate adversary verdict, validated retrieved-pool IDs, citation disjointness, and co-occurrence searches.
4. `04-watch-live-simulator.png` — `/` Watch tab: Domain-grouped watches with Pause/Delete controls and live Gemini Flash-Lite classified alert with verbatim quote.
5. `05-backtests-multi-domain.png` — `/` Backtests tab: 4-domain selector (MemGPT, AnimateDiff, MusicGen, DreamGaussian) with Hide/Unhide date verification.
6. `06-judge-logs-firestore.png` — `/logs`: Live Firestore `llm_call_logs` verification table + Pacific daily budget counters.
7. `07-about-architecture-limits.png` — `/about`: Gemini model tier table, 4-card architecture summary, 12-domain Goldilocks bands, and scientific integrity guardrails.
8. `08-mobile-responsive.png` — `/` Mobile (390×844): Clean single-column layout with compact navigation bar and zero horizontal overflow.

---

## 8. Eligibility & Submission Fields Checklist

- [x] **Submission Deadline Verified:** Before Monday, 2027-01-11 10:59 Asia/Riyadh.
- [x] **Track Selected:** Science & Discovery.
- [x] **Runtime Gemini API Verified:** Server-side `@google/genai` calls logged to Firestore and publicly inspectable at `/logs` and `/api/health`.
- [x] **Public Live URL (No Paywall / No Login Wall):** `https://ais-pre-hx6djacdkbsakrm7g3u5l5-209154334471.europe-west2.run.app` (publish latest build via AI Studio Publish before final submission).
- [x] **Public Repository / AI Studio Link:** Synced via AI Studio GitHub integration; `.gitignore` excludes secrets; secret scan clean; CI workflow updated to `lts/*` Node.
- [x] **Language & Originality:** English UI, English documentation, English + subtitled demo plan; new work created for this hackathon.
- [x] **Non-Affiliation Compliance:** Name is `ArXynth` with explicit non-affiliation notice (`not affiliated with arXiv`) and arXiv interoperability thank-you.
- [ ] **Team / Owner Fields (Fill on Submission Portal):**
  - Team / Entrant Name: `[Enter your full name / Devpost handle]`
  - Contact Email: `[Enter your submission email]`
  - Country / Eligibility Confirmation: `[Confirm hackathon rules eligibility]`
  - Demo Video URL (YouTube / Vimeo, English + captions): `[Paste recorded 90s video URL]`
  - Public GitHub Repo URL: `[Paste synced public GitHub repository URL]`
