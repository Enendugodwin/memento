# Memento — proof suite results

Generated: 2026-12-29T16:14:15.235Z · model: `qwen3:1.7b` (ollama)

## **18 / 18 checks passing**

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Empty memory is honest | ✅ pass | I don't have an exam date stored for you, and I won't guess. Tell me something like "My exam is on 20 January 2027" and I'll remember it. |
| 2 | Stores exam date with citation | ✅ pass | Got it — I'll remember your exam is on 20 Jan 2027. That's 22 days from today. \| stored=2027-01-20 |
| 3 | Stores weakest area mapped to a domain/topic | ✅ pass | Noted — I'll focus on strengthening your understanding of Cryptography and tailor my quizzes to support your needs. \| area={"domain":"general","topic":"cryptography"} |
| 4 | New session recalls exam from Omega Memory | ✅ pass | Your exam is on 20 Jan 2027 — 22 days from today. |
| 5 | New session recalls full profile with citations | ✅ pass | Here's everything I have stored about you: • Exam date: 20 Jan 2027 • Weakest area: Cryptography If it isn't listed here, I don't know it. \| cites=2 |
| 6 | Fact update supersedes the previous record | ✅ pass | Updated. Your exam date moved from 20 Jan 2027 to 5 Mar 2027. That's 66 days from today. \| exam records=1 |
| 7 | New session returns the updated fact (not the old one) | ✅ pass | Your exam is on 5 Mar 2027 — 66 days from today. |
| 8 | No score fabricated before any quiz | ✅ pass | I haven't quizzed you yet, so I don't have any scores for you — I won't make one up. What I do know: your exam is on 5 Mar 2027; you told me Cryptography is you |
| 9 | Unknown probe refused instead of hallucinated | ✅ pass | I don't have anything stored or verified about your exam score, but I'm here to help with your exam date, weak areas, quiz progress, or explain Security+ topics |
| 10 | Quiz draws from stored weakest area | ✅ pass | Quiz time — General Security Concepts · cryptography (picked because your stored weakest area). Pick A, B, C or D. \| q=g1 General Security Concepts/cryptography |
| 11 | Answer is scored and mastery comes only from the attempt | ✅ pass | Correct — A hash function turns any input into a fixed-length digest. The same input always gives the same digest, and a \| {"correct":1,"attempted":1,"pct":100} |
| 12 | Progress reflects recorded attempt | ✅ pass | You've answered 1/1 quiz questions correctly (100%). General concepts: 1/1 (100%). No weak spot in your quiz record yet. You also told me Cryptography is your w |
| 13 | Forget returns a verified deletion receipt and removes the record | ✅ pass | Forgotten: Exam date (5 Mar 2027). I deleted 1 record through Omega Memory's verifiable delete (receipt d3df4af4…, sha256 2b28509b838c…). It's gone from any new \| receipt=sha256 2b28509b838c… verified=true |
| 14 | Forgotten fact is gone in a new session (no guessing) | ✅ pass | I don't have an exam date stored for you, and I won't guess. Tell me something like "My exam is on 20 January 2027" and I'll remember it. |
| 15 | Secrets are blocked from memory | ✅ pass | That looks like an API key. I won't store credentials or secrets in memory — please keep them in a password manager. |
| 16 | A new learner starts with empty memory (tenant isolation) | ✅ pass | I don't have anything stored about you yet. Tell me your exam date or weakest area and I'll remember it. \| facts=0 |
| 17 | Unknown topic is refused, not improvised | ✅ pass | That topic isn't in my verified notes, and I'd rather not guess. I can explain: cryptography, PKI, zero trust, phishing, malware and ransomware, SQL injection,  |
| 18 | Every LLM rephrase is checked by the grounding verifier | ✅ pass | 1 rephrased of 1 traced turns · verifier passed on all=true · model qwen3:1.7b |

Run it yourself: `npm run eval` (drives the real coach + Omega Memory end-to-end in an isolated data directory; writes `data/proof.json`, which the UI **Proof** tab renders).
