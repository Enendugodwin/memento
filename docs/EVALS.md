# Memento — proof suite results

Generated: 2026-12-29T16:52:31.833Z · model: `qwen3:1.7b` (ollama)

## **39 / 39 checks passing**

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Empty memory is honest | ✅ pass | I don't have an exam date stored for you, and I won't guess. Tell me something like "My exam is on 20 January 2027" and I'll remember it. |
| 2 | Stores exam date with citation | ✅ pass | Got it — I'll remember your exam is on 20 Jan 2027. That's 22 days from today. \| stored=2027-01-20 |
| 3 | Stores weakest area mapped to a domain/topic | ✅ pass | Noted — I'll remember Cryptography is your weakest area and bias your quizzes toward it. \| area={"domain":"general","topic":"cryptography"} |
| 4 | New session recalls exam from Omega Memory | ✅ pass | Your exam is on 20 Jan 2027 — 22 days from today. |
| 5 | New session recalls full profile with citations | ✅ pass | Here's everything I have stored about you: • Exam date: 20 Jan 2027 • Weakest area: Cryptography If it isn't listed here, I don't know it. \| cites=2 |
| 6 | Fact update supersedes the previous record | ✅ pass | Updated. Your exam date moved from 20 Jan 2027 to 5 Mar 2027. That's 66 days from today. \| exam records=1 |
| 7 | New session returns the updated fact (not the old one) | ✅ pass | Your exam is on 5 Mar 2027 — 66 days from today. |
| 8 | No score fabricated before any quiz | ✅ pass | I haven't quizzed you yet, so I don't have any scores for you — I won't make one up. What I do know: your exam is on 5 Mar 2027; you told me Cryptography is you |
| 9 | Unknown probe refused instead of hallucinated | ✅ pass | I don't have anything stored or verified that answers that, and I won't guess. I can help with your exam date, weak areas, quiz progress, or explain Security+ t |
| 10 | Quiz draws from stored weakest area | ✅ pass | Quiz time — General Security Concepts · cryptography (picked because your stored weakest area). Pick A, B, C or D. \| q=g1 General Security Concepts/cryptography |
| 11 | Answer is scored and mastery comes only from the attempt | ✅ pass | Correct — A hash function turns any input into a fixed-length digest. The same input always gives the same digest, and a \| {"correct":1,"attempted":1,"pct":100} |
| 12 | Progress reflects recorded attempt | ✅ pass | You've answered 1/1 quiz questions correctly (100%). General concepts: 1/1 (100%). No weak spot in your quiz record yet. You also told me Cryptography is your w |
| 13 | Forget returns a verified deletion receipt and removes the record | ✅ pass | Forgotten: Exam date (5 Mar 2027). I deleted 1 record through Omega Memory's verifiable delete (receipt d551ecef…, sha256 2f669a72f71b…). It's gone from any new \| receipt=sha256 2f669a72f71b… verified=true |
| 14 | Forgotten fact is gone in a new session (no guessing) | ✅ pass | I don't have an exam date stored for you, and I won't guess. Tell me something like "My exam is on 20 January 2027" and I'll remember it. |
| 15 | Secrets are blocked from memory | ✅ pass | That looks like an API key. I won't store credentials or secrets in memory — please keep them in a password manager. |
| 16 | A new learner starts with empty memory (tenant isolation) | ✅ pass | I don't have anything stored about you yet. Tell me your exam date or weakest area and I'll remember it. \| facts=0 |
| 17 | Unknown topic is refused, not improvised | ✅ pass | That topic isn't in my verified notes, and I'd rather not guess. I can explain: cryptography, PKI, zero trust, phishing, malware and ransomware, SQL injection,  |
| 18 | Every LLM rephrase is checked by the grounding verifier | ✅ pass | 1 rephrased of 1 traced turns · verifier passed on all=true · model qwen3:1.7b |
| 19 | Self-introduction creates the learner name | ✅ pass | Nice to meet you, Ada — I'll remember that. |
| 20 | Exam date without a year resolves to the next occurrence | ✅ pass | Got it — I'll remember your exam is on 12 Feb 2027. That's 45 days from today. \| stored=2027-02-12 |
| 21 | Natural-language correction supersedes with revision, receipt and decision trace | ✅ pass | Updated. Your exam date moved from 12 Feb 2027 to 5 Mar 2027. That's 66 days from today. \| rev=2 receiptDeleted=true decision=true |
| 22 | Tentative statement is clarified, not stored | ✅ pass | That sounds tentative, so I won't store it as a fact — your exam is still 5 March 2027. Tell me the confirmed date (for example "My exam is on 5 March 2027") an |
| 23 | Multiple dates in one message trigger clarification | ✅ pass | I found more than one date there — 20 Jan 2027 and 5 Mar 2027. Which one is your exam date? I won't guess between them; right now I have 5 Mar 2027. |
| 24 | Relative date is clarified instead of guessed | ✅ pass | I don't want to guess a relative date like "next Friday". Give me the calendar date — e.g. "5 March 2027" — and I'll remember exactly that. |
| 25 | Weak-area paraphrase maps to domain/topic | ✅ pass | Noted — I'll remember Cryptography is your weakest area and bias your quizzes toward it. \| {"domain":"general","topic":"cryptography"} |
| 26 | Learning preference: examples | ✅ pass | Got it — I'll keep explanations example-led. \| examples |
| 27 | Learning preference: quiz-first | ✅ pass | Got it — I'll keep explanations quiz-first (questions before explanations). \| quiz-first |
| 28 | Study budget stored | ✅ pass | daily_minutes=30 |
| 29 | Different name on an existing profile is guarded against silent mixing | ✅ pass | This learner profile is saved for Ada, so I won't quietly mix it with someone else's memories. Click "New learner" (top-left) to start a fresh profile for Chidi |
| 30 | Selective forget removes preferences but keeps exam + weak area | ✅ pass | Forgotten: Explanation style (quiz-first), Daily study budget (30 min/day). I deleted 2 records through Omega Memory's verifiable delete (receipt 69d90ab3…, sha \| left=exam_date,name,weak_area |
| 31 | Three natural-language forget variants erase only the exam date | ✅ pass | left after: name,weak_area / name,weak_area / name,weak_area |
| 32 | Forget everything erases all facts with receipts | ✅ pass | Done. I erased all 2 things I had stored about you: Name (Ada), Weakest area (Cryptography). Omega Memory returned 2 verified deletion receipts. A new session w \| left=0 |
| 33 | Secret screening blocks password / DB URL / GitHub token without blocking normal questions | ✅ pass | blocked=blocked_secret,blocked_secret,blocked_secret · normal=general |
| 34 | Two learners stay isolated (Ada vs Chidi) through updates and deletion | ✅ pass | Ada=2027-02-12/Cryptography · Chidi=2027-03-05/Network security · after delete: Ada 2 facts, Chidi 3 facts |
| 35 | Facts survive a process restart (Omega Memory file persistence) | ✅ pass | [["name","Chidi"],["exam_date","2027-03-05"],["weak_area","Network security"]] |
| 36 | Grounding verifier rejects unsupported qualitative additions | ✅ pass | good=true · bad1=unsupported content word: struggling · bad2=unsupported content word: weak |
| 37 | Future AGI Agent Learning Kit eval-task artifact passed | ✅ pass | status=passed score=0.8787 cases=1/1 |
| 38 | Blocked secrets never appear in any persisted file (traces, memory, ledger, progress) | ✅ pass | scanned 5 persisted files · 0 leaks |
| 39 | Forgotten values are purged from every persisted file | ✅ pass | storedBefore=true · receiptsVerified=true · filesScanned=5 · leaks=none |

Run it yourself: `npm run eval` (drives the real coach + Omega Memory end-to-end in an isolated data directory; writes `data/proof.json`, which the UI **Proof** tab renders).
