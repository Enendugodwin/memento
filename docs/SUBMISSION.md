# Future AGI Hacks 2026 — submission pack

**Form:** Spaces dashboard → Future AGI Hacks → Fill Project submission
<https://spaces.geekroom.co.in/dashboard/future-agi-hacks/forms/c4f8a2e1-9b3d-4e6f-8a7c-2d1e0f9b8a73>
Deadline: **Jan 7, 2027 · 7:29 PM GMT+1** (11:59 PM IST) · Team **Team Enendu**

## Fields

- **Problem statement:** `Open innovation` — education / study tools (a real problem the builder has: CompTIA Security+ prep)
- **Track:** `Best agent that remembers`
- **Project name:** `Memento`
- **GitHub repository:** https://github.com/Enendugodwin/memento
- **Demo video:** (paste YouTube/Loom/Drive link — video is rendered from the real app)
- **Live link:** local-first app (`npm install && npm start` → http://127.0.0.1:8787); no hosted deployment (runs with local Ollama, no API key needed). See README quickstart.
- **Presentation:** none (README + demo cover it)

## Problem description (paste into the form)

Memento is a CompTIA Security+ (SY0-701) study coach that remembers the learner across sessions — and refuses to guess.

Most study tools treat you like a stranger every time: they forget your exam date, re-teach what you already know, and invent a score when asked how you're doing. Memento is built for students and early-career security analysts preparing for Security+ who study in short sessions over weeks. It stores the facts that shape a study plan — exam date, weakest area, strongest area, explanation style and daily study budget — as user-scoped records in Future AGI Omega Memory (`FileMemoryStore`). Open a new session and it greets you with what it remembers, each item backed by a clickable citation to the exact memory record. When a fact changes ("my exam moved to 5 March"), Memento supersedes the old record through Omega Memory's verifiable delete and logs the change with a deletion receipt. When a learner says "forget my exam date", it erases the record and shows the receipt (`deleted=true`, `verified=true`, `sha256`); a new session genuinely cannot recall it. "I'm weakest at cryptography" maps to a SY0-701 domain/topic, and "Quiz me" draws from a curated 29-question bank biased to that area; mastery bars are computed only from recorded attempts. The agent uses an explicit tool loop (intent → Omega Memory recall → memory write / verifiable forget / quiz / progress → grounded draft), an optional local LLM (`qwen3:1.7b` via Ollama, or any OpenAI-compatible model) that may only rephrase the grounded draft, and a deterministic verifier that rejects any rewrite containing a number, date or month not already in the draft. Secrets are blocked from memory; every learner is isolated by `ownerId`.

**Stack:** TypeScript on Node 24 (no framework), vanilla ES-module UI, Future AGI Omega Memory 1.17.0, Ollama (local `qwen3:1.7b` default), Future AGI Agent Learning Kit 0.3.9 for offline task-evidence evaluation.

## Proof numbers

- `npm run eval` — **18/18 checks passing** (`docs/EVALS.md`, also shown in the app's Proof tab): cross-session recall, fact supersession, deterministic quiz mastery, verified deletion receipts, forgotten fact gone in a new session, no fabricated scores, unknown probes refused, secret blocking, tenant isolation, unknown topic refused, LLM rewrite verifier.
- Future AGI Agent Learning Kit `agent-learn eval-task` on a real 42-message / 18-tool-call Memento transcript:
  **status `passed` · score 0.8753 · 1/1 cases · 7/7 success criteria** (`evals/futureagi/memento_task_eval.json`, report in `evals/futureagi/MEMENTO_EVAL_REPORT.md`).

## Judge walkthrough (60 seconds)

1. `npm install && npm start` → http://127.0.0.1:8787 (Ollama optional; app still works without it).
2. "My exam is on 20 January 2027." → citation chip + Memory card + Ledger "Remembered".
3. "I'm weakest at cryptography." → mapped to General Security Concepts / cryptography.
4. **New session** → welcome-back cites both facts. "When is my exam?" → 20 Jan 2027 + citation.
5. "Actually my exam moved to 5 March 2027." → ledger shows `20 Jan 2027 → 5 Mar 2027` + receipt; new session recalls only 5 Mar.
6. "Quiz me" → question from the weak area; answer → scored; mastery bar moves. "How am I doing?" → exact 1/1 (100%). "What score did I get on my last mock exam?" → honest refusal.
7. "Forget my exam date." → verifiable deletion receipt card. **New session** → "When is my exam?" → "I don't have an exam date stored for you, and I won't guess."
8. Try "My API key is sk-…" → blocked; "Explain the offside rule" → refused. Open **Trace** and **Proof** tabs.
9. **New learner** → any id → starts with empty memory (isolation).

## Before submitting

- [ ] Video link added (≤ 3 min, viewable by anyone with the link)
- [ ] Repo public + README current (https://github.com/Enendugodwin/memento)
- [ ] Submit on Spaces → project submission form
