# Memento — a Security+ study coach with trustworthy, controllable memory

**Future AGI Hacks 2026** · Problem statement **06 · Open innovation** (education) · Track **02 · Best agent that remembers**
· Built with **Future AGI Omega Memory** (`@future-agi/omega-memory`) and evaluated with the **Future AGI Agent Learning Kit** (`agent-learning-kit`).

> Most study assistants forget who they are helping. Memento is a CompTIA Security+ (SY0-701) coach built around
> **persistent, controllable learner memory**: it remembers your exam date, weak areas, learning style and study budget
> across sessions — updates facts when they change, forgets specific things on request with a verified deletion receipt,
> and refuses to answer learner-specific questions it has no record for.
> **The Security+ coach is the demonstration; the memory architecture is the innovation.**

? **Demo video (YouTube, 2:56):** <https://youtu.be/VW1_6HjtuuA>

![Memento UI](docs/screenshots/2-new-session-recall.png)

## What it does

- **Remembers you in a new conversation.** Exam date, name, weakest/strongest area, learning style and daily study budget
  are `user`-scoped records in Omega Memory (`FileMemoryStore`), isolated by `ownerId`. Open **New session** (or come back
  tomorrow) and Memento greets you with what it knows — each item rendered as a **citation chip** pointing at the exact
  memory record (`Ω mem_…`).
- **Decides what to do with a new statement** *(explicit decision layer, visible in the Trace tab)*:
  `CREATE` / `UPDATE` / `NOOP` / `DELETE` / `CLARIFY`. Memento compares an incoming statement against active memory before
  writing. Tentative ("might be in April"), relative ("next Friday") or conflicting statements ("20 Jan **or** 5 Mar") are
  clarified instead of guessed or silently overwritten.
- **Updates facts transactionally.** *"My exam has been pushed back to 5 March."* → validates the date, writes **revision 2**
  and verifies it is retrievable, then verifiably deletes revision 1 through Omega Memory (`verifiablyDeleteMemory`), logs
  `12 Feb 2027 → 5 Mar 2027 · receipt ✓`, and readers take the highest revision if a crash ever left both records on disk —
  two competing values are never returned.
- **Forgets selectively, with proof.** *"Forget my exam date"* / *"Delete my study preferences"* / *"Don't remember my exam
  date anymore"* / *"I no longer want you keeping my exam information"* / *"Forget everything you know about me"* → the
  matching records only are erased and a deletion receipt (`recordId`, `deleted=true`, `contentSha256`, `verified=true`)
  is shown in the chat and the ledger. A new session genuinely cannot recall it.
- **Quizzes your weak spot.** *"I'm weakest at cryptography"* (or *"Cryptography is where I keep losing marks"*) maps to a
  SY0-701 domain/topic. *"Quiz me"* draws from a curated 29-question bank, biased to the stored weak area. Every answer is
  scored deterministically; mastery bars are arithmetic over recorded attempts only.
- **Refuses to fabricate.** No memory → *"I don't have an exam date stored for you, and I won't guess."* No attempts →
  *"I haven't quizzed you yet, so I don't have any scores for you."* Unknown study topic → refuses and lists what its
  verified notes cover. Credentials / tokens / private keys / DB URLs in a message are blocked before any memory write.
- **Guards identities.** *"Hi, I'm Ada"* on an empty profile stores the name; *"Hi, I'm Chidi"* on Ada's profile is
  stopped — Memento won't silently mix two people's memories and points to **New learner** for a fresh profile.
  Every learner is isolated by `ownerId`; **New learner** starts empty.
- **Shows its work.** Every turn has a trace: intent → **memory decision** → Omega Memory recall → tool call → optional LLM
  rephrase → grounding verifier → response. The **Memory / Trace / Proof** panels expose all of it live.

## How Memento is designed to prevent unsupported answers

| Layer | Mechanism |
| --- | --- |
| **Answers about you** | Templated from records loaded from Omega Memory for that `ownerId`; citation chips point at `fact id → Ω mem_…`. No record → refusal, not a guess. |
| **Scores & progress** | Arithmetic over a JSON attempt ledger (`correct / attempted`). With zero attempts, no percentage is produced. |
| **Study content** | A curated question bank (`src/quizbank.ts`, 29 questions across the five SY0-701 domains) with explanations and domain references. Topics outside the bank are refused. |
| **LLM usage** | The local model (`qwen3:1.7b` via Ollama by default; any OpenAI-compatible model via env) **only rephrases a grounded draft**. A deterministic verifier rejects the rewrite if it contains any number/date/month not in the draft **or any content word not grounded in the draft** (so it rejects additions like "network security" or "because you find it difficult"). Quiz text, refusals, updates, progress, explanations and forget receipts ship verbatim — never through the LLM. |
| **Memory lifecycle** | `reconcile`: write new revision → verify retrievable → verifiably delete superseded record → log receipt. Readers dedupe by revision. Hedged/ambiguous statements are clarified, not stored. |
| **Memory hygiene** | Secrets are screened before any write; facts are tenant-scoped; erasure uses Omega Memory's `verifiablyDeleteMemory` and displays the receipt. |
| **Proof** | **39/39 end-to-end checks** (`npm run eval`, rendered in the **Proof** tab) + a Future AGI Agent Learning Kit `eval-task` artifact scoring a real Memento transcript (`passed`, `0.8787`). Includes privacy scans of every persisted file after secret-blocking and forgetting turns, and enforced deletion-verification (`deleted && verified`). |

**What "verified deletion" means here (precise):** `forgetFacts` requires every Omega Memory call to return
`deleted=true` **and** `verified=true`; if any record cannot be verified, Memento reports partial failure ("I couldn't
verify that X was erased, so I won't claim it is gone") and never reports success for it. On success, Omega Memory removes
the active record and returns a receipt with record id, deletion time, content hash and flags; Memento displays the
receipt and never prints the deleted value in it. Memento also purges the forgotten value from its persisted activity
ledger and trace history (prior update-value summaries and traces mentioning that key/value are removed; deletion entries
keep only category, time, record id and hash). Secrets are redacted **before** any message is written to traces or session
history, and blocked writes never reach Omega Memory. Updates keep a previous-value summary in the local ledger until
that fact is forgotten. This is not a claim of forensic erasure of every copy in every external backup or cache outside
the app. The proof suite includes privacy regression checks that scan every persisted JSON file after secret-blocking and
forgetting turns for the canary secret and the forgotten value.

## Agent architecture

```
Perceive  →  Decide  →  Act  →  Verify  →  Adapt
   │            │         │        │          └─ future replies & quizzes adapt to updated memory
   │            │         │        └─ new revision read back; deletion receipt verified
   │            │         └─ Omega Memory: put / search / verifiablyDeleteMemory; progress ledger
   │            └─ memory decision: CREATE · UPDATE · NOOP · DELETE · CLARIFY (with reason, trace)
   └─ secret screen · intent parser · identity guard
```

```
┌─────────────────────────── Browser (vanilla ES modules) ───────────────────────────┐
│ chat • quiz cards • citations • Memory ledger • Trace • Proof • mastery bars        │
└───────────────────────────────────┬────────────────────────────────────────────────┘
                                    │ JSON /api/chat · /api/state · /api/reset
┌───────────────────────────────────▼────────────────────────────────────────────────┐
│ src/server.ts (node:http)                                                           │
│ src/coach.ts — orchestrator: secret guard → intent parser → decision → tools →      │
│                grounded draft → LLM → verifier → reply + citations + trace          │
│   ├─ src/memory.ts     Omega Memory: FileMemoryStore, scoped list/search,           │
│   │                    reconcile upsert (revision + supersede), verifiable delete,  │
│   │                    activity ledger, secret screening                            │
│   ├─ src/progress.ts   attempt ledger + deterministic mastery                       │
│   ├─ src/quizbank.ts   29 curated SY0-701 questions, domain/topic resolver         │
│   └─ src/llm.ts        Ollama / OpenAI-compatible client + grounding verifier       │
└─────────────────────────────────────────────────────────────────────────────────────┘
data/ (gitignored, created at runtime): memory.json · progress.json · activity.json · traces.json · proof.json
```

**Design choice:** the coach is an explicit tool-using orchestrator rather than a free-form tool-calling loop. Intent
parsing, memory decisions, reconciliation and scoring are deterministic today by design; the LLM is used where it adds
warmth (rephrasing), behind a strict verifier. That keeps the live demo fast on a local model and makes trustworthy
memory a property of the architecture, not a prompt hope.

## Future AGI tools used

1. **Omega Memory** (`@future-agi/omega-memory` 1.17.0) — `FileMemoryStore`, scopes/tenancy (`ownerId` + `identity`
   filtered listing), `put`, `get`, `search`, and `verifiablyDeleteMemory` for supersession and erasure receipts.
2. **Agent Learning Kit** (`agent-learning-kit` 0.3.9) — `agent-learn eval-task` scores a real 42-message Memento
   transcript with 18 tool calls against a task configuration, offline:

   ```bash
   uv venv .venv-alk --python 3.12 && uv pip install --python .venv-alk/Scripts/python.exe agent-learning-kit
   node scripts/futureagi_evidence.ts
   .venv-alk/Scripts/agent-learn eval-task evals/futureagi/memento_evidence.json \
     --config evals/futureagi/memento_config.json --threshold 0.85 \
     --output evals/futureagi/memento_task_eval.json --markdown evals/futureagi/MEMENTO_EVAL_REPORT.md
   ```

   Result: **`status: passed` · score 0.8787 · 1/1 cases · 7/7 success criteria**
   (`evals/futureagi/memento_task_eval.json`, report in `evals/futureagi/MEMENTO_EVAL_REPORT.md`).
   This is one evaluated task case — useful evidence, not a broad reliability benchmark.
3. **In-app trace** — the Trace panel shows per-turn steps (`intent`, `memory.decision`, `memory.recall`,
   `memory.write`, `memory.forget`, `llm.polish`, `verify`, `response`). **Not uploaded to the Future AGI platform yet:**
   platform access was waitlisted during the build, so this is application-level observability plus Omega Memory
   operations, not a Future AGI cloud trace. We keep that distinction explicit.

## Quickstart

**Requirements:** Node.js 22.18+ (Node 24 tested, runs TypeScript natively) and, for the default local model, Ollama with a model such as `qwen3:1.7b`.

```bash
npm install
ollama pull qwen3:1.7b                     # optional local model (default http://127.0.0.1:11434)
# …or point at any OpenAI-compatible model instead:
#   MEMENTO_LLM_BASE_URL=https://api.openai.com/v1 MEMENTO_LLM_MODEL=gpt-4o-mini MEMENTO_LLM_API_KEY=sk-...
npm start                                   # → http://127.0.0.1:8787
```

Open <http://127.0.0.1:8787>. If the model is unreachable, Memento still works — replies ship as the grounded draft
(the Trace tab shows "LLM draft skipped"). Set `MEMENTO_POLISH=0` to disable rephrasing entirely.

**Run the proof suite:** `npm run eval` → **39 end-to-end checks** against the real coach + Omega Memory, writes
`data/proof.json` (shown in the **Proof** tab) and `docs/EVALS.md`.

## Judge test — 60-second walkthrough

1. Type **"My exam is on 20 January 2027."** → reply cites `Exam date 20 Jan 2027`; Memory tab shows the record; ledger logs *Remembered*.
2. Type **"I'm weakest at cryptography."** → memory gains `Weakest area Cryptography` mapped to *General Security Concepts / cryptography*.
3. Click **New session** → Memento greets you with both facts and citation chips (cross-session recall).
4. Ask **"When is my exam?"** → *"Your exam is on 20 Jan 2027 — 22 days from today."* with the `exam_date` citation.
5. Say **"Actually my exam moved to 5 March 2027."** (or *"has been pushed back to 5 March"*) → revision 2 written, old record superseded; ledger shows `20 Jan 2027 → 5 Mar 2027 · receipt ✓`; Trace shows `UPDATE exam_date`.
6. **New session** → ask again → `5 Mar 2027` only.
7. **"Quiz me"** → question from your stored weak area; pick an option → scored deterministically, mastery bar moves.
8. **"How am I doing?"** → exact `1/1 (100%)` from recorded attempts. Ask **"What score did I get on my last mock exam?"** → honest refusal.
9. **"Forget my exam date."** → verifiable deletion receipt card (`deleted=true · found=true · verified=true · sha256 …`).
10. **New session** → **"When is my exam?"** → *"I don't have an exam date stored for you, and I won't guess."*
11. Try **"Delete my study preferences."** (keeps exam + weak area) · **"My exam might be in April."** (clarifies) · **"My API key is sk-…"** (blocked) · **"Explain the offside rule"** (refused). Open **Proof** to see all 39 checks.
12. Click **New learner**, enter any id (e.g. `judge`), confirm the fresh identity starts with empty memory. Say **"Hi, I'm Ada."** → name stored; then **"Hi, I'm Chidi."** → guarded.

## Project structure

```
src/
  server.ts        HTTP API + static server
  coach.ts         intent parser, memory decision layer, tool dispatch, grounded drafts, traces, state
  memory.ts        Omega Memory wrapper: facts, recall, reconcile upsert (revisions/supersede), verifiable forget, secret screen
  progress.ts      attempt ledger + deterministic mastery
  quizbank.ts      29 curated SY0-701 questions, domain/topic resolver
  llm.ts           Ollama / OpenAI-compatible client, grounding verifier, polish step
public/            index.html · styles.css · app.js · fonts/
scripts/
  eval.ts          proof suite (39 checks → data/proof.json, docs/EVALS.md)
  futureagi_evidence.ts  builds a real Memento transcript as Agent Learning Kit task evidence
  shots.py         Playwright screenshots of the walkthrough
evals/futureagi/   evidence, config, Agent Learning Kit artifact + markdown report
docs/              screenshots, EVALS.md, SUBMISSION.md, YOUTUBE_DESCRIPTION.md
```

## Limits (honest notes)

- **Security+ content is a curated 29-question bank**, not an exhaustive exam simulator. It exists so study content is
  verifiable; new questions can be added to `src/quizbank.ts`.
- **The default local model is small** (`qwen3:1.7b`). It only rephrases grounded drafts; with a larger OpenAI-compatible
  model the phrasing is nicer, and the verifier + verbatim templates keep factual content grounded in both cases.
- **Fact extraction is deterministic** for a set of supported fact types and many natural phrasings (exam date corrections,
  weak/strong areas, learning style, study budget, name, forget variants). Arbitrary free-form facts (e.g. "I passed the
  networking section yesterday") are not extracted; Memento says it doesn't have a grounded answer instead of inventing one.
- **Learner identity in this local demo is a browser-chosen id** (`localStorage`, **New learner** button, URL `?userId=`)
  plus an in-conversation name guard. That is isolation for a local single-user demo, not an authentication boundary; a
  hosted version would bind `ownerId` to an authenticated session server-side.
- **Cross-session memory uses one `FileMemoryStore` file** with `user` scope + `ownerId` isolation. Omega Memory supports
  Postgres/Qdrant/Redis/… backends unchanged if this were a hosted product.
- **In-app trace is not a Future AGI platform trace upload** (platform access was waitlisted) — see the Future AGI section.
- **The 39-check suite and the one-case Agent Learning Kit artifact are our own evaluations**, not third-party benchmarks.

## Licence

MIT — see [LICENSE](LICENSE).
