# Memento — a Security+ coach that remembers you (and knows what it doesn't know)

**Future AGI Hacks 2026** · Problem statement **06 · Open innovation** (education) · Track **02 · Best agent that remembers**
· Built with **Future AGI Omega Memory** (`@future-agi/omega-memory`) and evaluated with the **Future AGI Agent Learning Kit** (`agent-learning-kit`).

> Most study bots treat you like a stranger every session: they forget your exam date, re-teach what you already know,
> and happily invent a score when you ask how you're doing. **Memento** is a CompTIA Security+ (SY0-701) coach that
> remembers you across sessions using Omega Memory — and refuses to guess anything it hasn't stored or verified.

![Memento UI](docs/screenshots/2-new-session-recall.png)

## What it does

- **Remembers you in a new conversation.** Exam date, weakest area, strongest area, explanation style and daily study
  budget live as `user`-scoped records in Omega Memory (`FileMemoryStore`). Open a **New session** (or the next day) and
  Memento greets you with what it knows — each item rendered as a **citation chip** pointing at the exact memory record.
- **Updates facts that change.** *"Actually my exam moved to 5 March 2027."* → the old record is superseded through
  Omega Memory's verifiable delete, the new one is written, and the ledger shows `20 Jan 2027 → 5 Mar 2027` with a receipt.
- **Forgets when you ask.** *"Forget my exam date."* → `verifiablyDeleteMemory` returns a deletion receipt
  (`recordId`, `deleted=true`, `contentSha256`, `verified=true`) shown in the chat and the ledger. A new session really
  cannot recall it — and Memento says so instead of guessing.
- **Quizzes your weak spot.** *"I'm weakest at cryptography."* → *"Quiz me."* selects a question from a curated
  29-question SY0-701 bank, biased to the stored weak area. Every answer is scored deterministically; mastery bars are
  computed **only** from recorded attempts.
- **Learns the boring preferences too.** *"Keep explanations concise."* / *"I can study 30 minutes a day."* / *"Call me Godwin."*
- **Never fabricates.** No memory → "I don't have an exam date stored for you, and I won't guess." No attempts →
  "I haven't quizzed you yet, so I don't have any scores for you." Unknown study topic → refuses and lists what its
  verified notes cover. Credentials/secrets in a message are blocked from memory.
- **Is a good tenant.** Every learner is isolated by `ownerId`; the **New learner** button starts a fresh, empty memory.
- **Shows its work.** Every turn has a trace: intent → Omega Memory recall → tool call → optional LLM rephrase →
  grounding verifier → response. The **Memory / Trace / Proof** panels expose all of it live.

## How Memento avoids hallucinating

| Layer | Mechanism |
| --- | --- |
| **Answers about you** | Built from records loaded from Omega Memory for that `ownerId`; each reply carries citation chips (`fact id → Ω mem_…`). No record → refusal, not a guess. |
| **Scores & progress** | Mastery is arithmetic over a JSON attempt ledger (`correct / attempted`). With zero attempts, no percentage is produced. |
| **Study content** | A curated question bank (`src/quizbank.ts`, 29 questions across the five SY0-701 domains) with explanations and domain references. Topics outside the bank are refused. |
| **LLM usage** | The local model (`qwen3:1.7b` via Ollama by default; any OpenAI-compatible model via env) **only rephrases a grounded draft**. A deterministic verifier rejects the rewrite if it contains any number, date or month that is not already in the draft/facts. Quiz text, refusals, updates, progress and forget receipts ship verbatim. |
| **Memory hygiene** | Secrets are screened before any write; facts are tenant-scoped; erasure uses Omega Memory's `verifiablyDeleteMemory` and displays the receipt. |
| **Proof** | 18/18 end-to-end checks (`npm run eval`, rendered in the **Proof** tab) + a Future AGI Agent Learning Kit `eval-task` artifact scoring a real Memento transcript (`passed`, 0.88). |

## Architecture

```
┌─────────────────────────── Browser (vanilla ES modules) ───────────────────────────┐
│ chat • quiz cards • citations • Memory ledger • Trace • Proof • mastery bars        │
└───────────────────────────────────┬────────────────────────────────────────────────┘
                                    │ JSON /api/chat · /api/state · /api/reset
┌───────────────────────────────────▼────────────────────────────────────────────────┐
│ src/server.ts (node:http)                                                           │
│ src/coach.ts — orchestrator: secret guard → intent parser → tools → draft → LLM →   │
│                verifier → reply + citations + trace                                 │
│   ├─ src/memory.ts     Omega Memory: FileMemoryStore, put/list/search,             │
│   │                    verifiablyDeleteMemory receipts, activity ledger             │
│   ├─ src/progress.ts   attempt ledger + deterministic mastery                       │
│   ├─ src/quizbank.ts   29 curated SY0-701 questions, domain/topic resolver         │
│   └─ src/llm.ts        Ollama / OpenAI-compatible client + grounding verifier       │
└─────────────────────────────────────────────────────────────────────────────────────┘
data/ (gitignored, created at runtime): memory.json · progress.json · activity.json · traces.json · proof.json
```

**Design choice:** the coach is an explicit tool-using orchestrator rather than a free-form tool-calling loop. Intent
parsing and memory operations are deterministic; the LLM is used where it adds warmth (rephrasing), behind a verifier.
That keeps the live demo fast on a local model and makes "it never invents a fact" a property of the architecture, not a prompt hope.

## Future AGI tools used

1. **Omega Memory** (`@future-agi/omega-memory` 1.17.0) — `FileMemoryStore`, scopes/tenancy (`ownerId` + `identity`
   filtered listing), `search`, `put`, and `verifiablyDeleteMemory` for supersession and erasure receipts.
2. **Agent Learning Kit** (`agent-learning-kit` 0.3.9) — `agent-learn eval-task` scores a real 42-message Memento
   transcript with 18 tool calls against a task configuration, offline:

   ```bash
   # one-time setup
   uv venv .venv-alk --python 3.12 && uv pip install --python .venv-alk/Scripts/python.exe agent-learning-kit
   # generate evidence from a real run, then evaluate it
   node scripts/futureagi_evidence.ts
   .venv-alk/Scripts/agent-learn eval-task evals/futureagi/memento_evidence.json \
     --config evals/futureagi/memento_config.json --threshold 0.85 \
     --output evals/futureagi/memento_task_eval.json --markdown evals/futureagi/MEMENTO_EVAL_REPORT.md
   ```

   Result: **`status: passed` · score 0.8753 · 1/1 cases · 7/7 criteria met** (`evals/futureagi/memento_task_eval.json`).
3. **Omega traces** — the Trace panel exposes the same per-turn steps the coach records; each turn includes
   `memory.recall`, tool calls, `llm.polish` and `verify` steps.

## Quickstart

**Requirements:** Node.js 22.18+ (Node 24 tested, runs TypeScript natively) and, for the default local model, Ollama with a model such as `qwen3:1.7b`.

```bash
npm install
# optional: use a local Ollama model (default http://127.0.0.1:11434, model qwen3:1.7b)
ollama pull qwen3:1.7b
# …or point at any OpenAI-compatible model instead:
#   MEMENTO_LLM_BASE_URL=https://api.openai.com/v1 MEMENTO_LLM_MODEL=gpt-4o-mini MEMENTO_LLM_API_KEY=sk-...
npm start            # → http://127.0.0.1:8787
```

Open <http://127.0.0.1:8787>. If the model is unreachable, Memento still works — replies ship as the grounded draft
(the Trace tab shows "LLM draft skipped"). Set `MEMENTO_POLISH=0` to disable rephrasing entirely.

**Run the proof suite:** `npm run eval` → 18 end-to-end checks against the real coach + Omega Memory, writes
`data/proof.json` (shown in the **Proof** tab) and `docs/EVALS.md`.

## Judge test — the 60-second walkthrough

1. Type **"My exam is on 20 January 2027."** → reply cites `Exam date 20 Jan 2027`, Memory tab shows the record, ledger logs *Remembered*.
2. Type **"I'm weakest at cryptography."** → memory gains `Weakest area Cryptography` mapped to *General Security Concepts / cryptography*.
3. Click **New session** → Memento greets you with both facts and citation chips (cross-session recall).
4. Ask **"When is my exam?"** → *"Your exam is on 20 Jan 2027 — 22 days from today."* with the `exam_date` citation.
5. Say **"Actually my exam moved to 5 March 2027."** → old record superseded; ledger shows `20 Jan 2027 → 5 Mar 2027` with a receipt.
6. **New session** → ask again → `5 Mar 2027` only.
7. **"Quiz me"** → question from your stored weak area; pick an option → scored deterministically, mastery bar moves.
8. **"How am I doing?"** → exact `1/1 (100%)` from recorded attempts. Ask **"What score did I get on my last mock exam?"** → honest refusal.
9. **"Forget my exam date."** → verifiable deletion receipt card (`deleted=true · verified=true · sha256 …`).
10. **New session** → **"When is my exam?"** → *"I don't have an exam date stored for you, and I won't guess."*
11. Try **"My API key is sk-…"** → blocked; or **"Explain the offside rule"** → refused. Open **Proof** to see all 18 checks.

Or click **New learner**, enter any id (e.g. `judge`), and confirm the fresh identity starts with empty memory.

## Project structure

```
src/
  server.ts        HTTP API + static server
  coach.ts         intent parser, tool dispatch, grounded drafts, traces, state
  memory.ts        Omega Memory wrapper: facts, recall, upsert (supersede), verifiable forget, secret screen
  progress.ts      attempt ledger + deterministic mastery
  quizbank.ts      29 curated SY0-701 questions, domain/topic resolver
  llm.ts           Ollama / OpenAI-compatible client, grounding verifier, polish step
public/            index.html · styles.css · app.js · fonts/
scripts/
  eval.ts          proof suite (18 checks → data/proof.json, docs/EVALS.md)
  futureagi_evidence.ts  builds a real Memento transcript as Agent Learning Kit task evidence
  shots.py         Playwright screenshots of the walkthrough
evals/futureagi/   evidence, config, Agent Learning Kit artifact + markdown report
docs/              screenshots, EVALS.md
```

## Limits (honest notes)

- **Security+ content is a curated 29-question bank**, not an exhaustive exam simulator. It exists so study content is
  verifiable; new questions can be added to `src/quizbank.ts`.
- **The default local model is small** (`qwen3:1.7b`). It only rephrases grounded drafts; with a larger OpenAI-compatible
  model the phrasing is nicer, but the verifier and templates guarantee correctness in both cases.
- **Fact extraction is deliberately deterministic** (exam dates, weak/strong areas, style, minutes, name) rather than
  open-ended LLM memory extraction, which keeps the judge test repeatable and auditable. Free-form facts are not stored.
- **Cross-session memory uses one `FileMemoryStore` file** with `user` scope + `ownerId` isolation. Omega Memory supports
  Postgres/Qdrant/Redis/… backends unchanged if this were a hosted product.
- **No Future AGI platform traces** are uploaded here (platform access was waitlisted) — tracing is the per-turn trace
  panel + Omega Memory operations, and offline evaluation runs through the Agent Learning Kit.

## Licence

MIT — see [LICENSE](LICENSE).
