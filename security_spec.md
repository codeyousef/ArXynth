# Research Combiner — Firestore Security Specification (Phase 0 TDD)

## Access Model
Research Combiner is a public, no-login hackathon evaluation tool ("no login wall for judges") backed by Google Cloud Firestore (AI Studio Starter Tier). There is **zero PII** stored in any collection (`ideas`, `papers`, `combos`, `watches`, `alerts`, `llm_call_logs`, `budget_counters`). Security is enforced through:
1. Default-deny catch-all (`match /{document=**} { allow read, write: if false; }`).
2. Strict `isValidId()` path validation (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on every single-document operation.
3. Strict standalone `isValid[Entity]()` schema helpers on every `create` and `update` enforcing `keys().hasAll(...)`, `keys().hasOnly(...)`, exact field types, bounded `.size()` limits on every string and array, and enum membership checks.
4. Append-only immutability on `llm_call_logs` and `alerts` (no client updates or deletes).
5. Action-based `affectedKeys().hasOnly(...)` on all mutable entities (`ideas`, `papers`, `combos`, `watches`, `budget_counters`) with immutable `id` and `createdAt` fields.
6. Explicit bounded `list` queries (no PII collections exist; public research catalog and audit log).

## Data Invariants
1. No unknown/shadow fields are accepted in any collection (`keys().hasOnly(...)`).
2. Every document ID matches `^[a-zA-Z0-9_\-]+$` and is <= 128 characters.
3. Every string field enforces an upper `.size()` bound matching `firebase-blueprint.json`.
4. Every list field enforces an upper `.size()` bound (`<= 20` queries/comboIds/authors/categories, `<= 100` references).
5. `llm_call_logs` are strictly append-only: updates and deletes are denied (`allow update, delete: if false;`).
6. `alerts` are strictly append-only: updates and deletes are denied (`allow update, delete: if false;`).
7. `budget_counters` counters are non-negative integers bounded within sane daily ceilings (`0 <= count <= 10000`) and monotonic (`incoming >= existing`).
8. `combos.status` must be strictly `'shipped'` or `'killed'`.
9. `alerts.classification` must be strictly `'strengthens'`, `'kills'`, `'already-done'`, or `'irrelevant'`.
10. `papers.source` must be strictly `'arxiv'`, `'semantic_scholar'`, or `'openalex'`.
11. `llm_call_logs.status` must be strictly `'ok'`, `'error'`, `'fallback_ok'`, or `'budget_blocked'`.
12. `ideas.createdAt`, `combos.createdAt`, `watches.createdAt` are immutable across updates.

## The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Shadow field on Idea create**: `{ id: "idea_1", ideaHash: "abcd1234", prompt: "faster 3D", createdAt: "...", updatedAt: "...", isAdmin: true }` -> rejected by `hasOnly`.
2. **Oversized document ID poisoning**: path `/papers/${"a".repeat(200)}` -> rejected by `isValidId`.
3. **Oversized abstract DoW attack**: `/papers/p1` with `abstract` > 6000 chars -> rejected by `.size() <= 6000`.
4. **Invalid paper source enum**: `/papers/p1` with `source: "random_blog"` -> rejected by enum allowlist.
5. **Mutating append-only llm_call_logs**: `update` or `delete` on `/llm_call_logs/log_1` -> rejected by `allow update, delete: if false`.
6. **Mutating append-only alerts**: `update` or `delete` on `/alerts/alert_1` -> rejected by `allow update, delete: if false`.
7. **Invalid alert classification**: `/alerts/a1` with `classification: "novel_breakthrough"` -> rejected by enum allowlist.
8. **Budget counter decrement tampering**: updating `/budget_counters/2027-01-01` to reduce `flashPrimaryUsed` from 5 to 0 -> rejected by monotonic check.
9. **Combo status spoofing**: `/combos/c1` with `status: "verified_patent"` -> rejected by enum allowlist.
10. **Immutable createdAt tampering**: updating `/watches/w1` with modified `createdAt` -> rejected by `incoming().createdAt == existing().createdAt`.
11. **Unbounded array injection on Watch**: `/watches/w1` with `queries` array of length 50 -> rejected by `.size() <= 20`.
12. **Unregistered collection write**: writing to `/admin_secrets/doc1` -> rejected by default-deny catch-all `match /{document=**}`.
