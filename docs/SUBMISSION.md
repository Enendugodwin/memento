# Future AGI Hacks 2026 — submission pack

**Form:** Spaces dashboard → Future AGI Hacks → Fill Project submission
<https://spaces.geekroom.co.in/dashboard/future-agi-hacks/forms/c4f8a2e1-9b3d-4e6f-8a7c-2d1e0f9b8a73>
Deadline: **Jan 7, 2027 · 7:29 PM GMT+1** (11:59 PM IST) · Team **Team Enendu**

## Fields

- **Problem statement:** `Open innovation` — education / study tools (CompTIA Security+ SY0-701 preparation)
- **Track:** `Best agent that remembers`
- **Project name:** `Memento`
- **GitHub repository:** https://github.com/Enendugodwin/memento
- **Demo video:** (paste YouTube/Loom/Drive link — recorded from the real app)
- **Live link:** local-first app (`npm install && npm start` → http://127.0.0.1:8787); no hosted deployment (runs with local Ollama, no API key needed). See README quickstart.
- **Presentation:** none (README + demo cover it)

## Problem description (paste into the form)

Memento is a persistent AI study coach for CompTIA Security+ SY0-701 preparation, built with Future AGI Omega Memory.

Unlike conventional study assistants that treat every conversation as a fresh interaction, Memento maintains an auditable learner memory across sessions. It remembers exam dates, learning preferences and weak areas, adapts quizzes to learner needs, and tracks mastery using deterministic scoring.

Its defining capability is controlled memory management: Memento can identify new information, update conflicting facts, retrieve previously learned information and verifiably delete memories when requested. An explicit memory-decision layer (CREATE / UPDATE / NOOP / DELETE / CLARIFY) means it decides what to remember, when to update existing knowledge, when to ask for clarification (tentative, relative or conflicting dates), and when to erase. Updates are transactional-style — write and verify the new revision before verifiably deleting the superseded record — so two competing values are never returned. Forgetting is selective (e.g. delete study preferences while keeping the exam date) and returns an Omega Memory deletion receipt.

Memento also prioritises reliability. Personal answers are grounded in retrieved memory records with clickable citations, quiz content comes from a curated 29-question SY0-701 bank, and the optional local LLM (qwen3:1.7b via Ollama, or any OpenAI-compatible model) is restricted to rephrasing verified responses behind a deterministic grounding verifier that rejects any added number/date/month or ungrounded content word. Unknown facts are refused rather than guessed, secrets are blocked before any memory write, and a second name on an existing profile is guarded against silent memory mixing.

The project includes a 39-check end-to-end evaluation suite and a Future AGI Agent Learning Kit eval-task artifact scoring a real Memento transcript at 0.8787 (passed).

Memento remembers what matters, knows what it doesn't know, and respects when you ask it to forget.

**Stack:** TypeScript on Node 24 (no framework), vanilla ES-module UI, Future AGI Omega Memory 1.17.0, Ollama (local `qwen3:1.7b` default), Future AGI Agent Learning Kit 0.3.9 for offline task-evidence evaluation.

## Proof numbers

- `npm run eval` — **39/39 checks passing** (`docs/EVALS.md`, also shown in the app's Proof tab): cross-session recall, revisioned transactional updates + decision trace, hedged/multi-date/relative clarification, self-introduction + identity guard, paraphrase mapping, selective forget variants, forget-everything receipts, expanded secret screening, two-learner isolation through updates/deletion, process-restart persistence, verifier semantic rejection, quiz-derived mastery only, honest refusals, unknown topic refusal, LLM rewrite verification, Agent Learning Kit artifact, blocked-secret privacy scan and forgotten-value purge scan across every persisted file.
- Future AGI Agent Learning Kit `agent-learn eval-task` on a real 42-message / 18-tool-call Memento transcript:
  **status `passed` · score 0.8787 · 1/1 cases · 7/7 success criteria** (`evals/futureagi/memento_task_eval.json`, report in `evals/futureagi/MEMENTO_EVAL_REPORT.md`).

## Claim hygiene (be precise if judges ask)

- **Hallucination:** "designed to prevent unsupported learner-specific answers through memory-grounded responses, deterministic scoring and verification" — not "never hallucinates". The LLM can only rephrase grounded drafts and is checked by a number/date/month + content-word verifier; factual replies ship verbatim.
- **Verified deletion:** deletes the active Omega Memory record and returns a receipt (record id, deletion time, hash, `deleted`/`verified` flags); the learner's local activity ledger retains an audit entry of the operation (and, for updates, the previous value summary). Receipts do not print the deleted value. Not a forensic guarantee over backups/caches.
- **Agent:** decisions are deterministic today by design (perceive → decide → act → verify → adapt); the agent does not fake autonomy.
- **Future AGI:** Omega Memory + Agent Learning Kit are real dependencies; in-app Trace is application-level observability + Omega Memory operations, **not** a Future AGI cloud trace upload (platform access was waitlisted).
- **Identity:** local demo isolates learners by browser-chosen `userId` + `ownerId` scoping and an in-conversation name guard — not an auth boundary.

## Judge walkthrough (60 seconds)

1. `npm install && npm start` → http://127.0.0.1:8787 (Ollama optional; app still works without it).
2. "My exam is on 20 January 2027." → citation chip + Memory card + Ledger "Remembered".
3. "I'm weakest at cryptography." → mapped to General Security Concepts / cryptography.
4. **New session** → welcome-back cites both facts. "When is my exam?" → 20 Jan 2027 + citation.
5. "Actually my exam moved to 5 March 2027." (or "has been pushed back to 5 March") → revision 2, ledger `20 Jan 2027 → 5 Mar 2027 · receipt ✓`, Trace shows `UPDATE exam_date`; new session recalls only 5 Mar.
6. "Quiz me" → question from the weak area; answer → scored; mastery bar moves. "How am I doing?" → exact 1/1 (100%). "What score did I get on my last mock exam?" → honest refusal.
7. "Forget my exam date." → verifiable deletion receipt card. **New session** → "When is my exam?" → "I don't have an exam date stored for you, and I won't guess."
8. Try "My exam might be in April." (clarifies) · "Delete my study preferences." (keeps exam) · "My API key is sk-…" (blocked) · "Explain the offside rule" (refused). Open **Trace** and **Proof** tabs.
9. **New learner** → any id → empty memory. "Hi, I'm Ada." → name; "Hi, I'm Chidi." → guarded (no silent mixing).

## Before submitting

- [x] Demo video re-recorded from final app (39/39 proof + decision trace) and uploaded: https://youtu.be/VW1_6HjtuuA
- [ ] Video link added (≤ 3 min, viewable by anyone with the link)
- [x] Repo public + README current (https://github.com/Enendugodwin/memento)
- [ ] Submit on Spaces → project submission form

## Submitted
- Spaces form status: **Submitted** (Dec 29, 2026, 6:10 PM GMT+1) ? Problem statement: Open innovation ? Track: Best agent that remembers ? Demo video: https://youtu.be/VW1_6HjtuuA ? Repo: https://github.com/Enendugodwin/memento
