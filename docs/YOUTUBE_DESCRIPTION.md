# YouTube upload kit — Memento demo

**Title (≤100 chars):** Memento — a Security+ study coach that remembers you (Future AGI Hacks 2026 demo)

**Description:**

Memento is a CompTIA Security+ (SY0-701) study coach that remembers you across sessions — and refuses to guess.

Built for Future AGI Hacks 2026 (Problem 06 · Open innovation · Track 02: Best agent that remembers).

• Remembers exam date, weakest area, explanation style and study budget in Future AGI Omega Memory (FileMemoryStore, user-scoped) — a new chat greets you with what it knows, every claim citing the stored record.
• Updates facts: "my exam moved to 5 March" supersedes the old record through Omega Memory's verifiable delete and logs a receipt.
• Forgets on request with a verifiable deletion receipt (record id, deleted=true, verified=true, sha256) — gone in every new session.
• Quizzes your weakest area from a curated 29-question SY0-701 bank; mastery is arithmetic over recorded attempts only.
• Never invents: no memory → "I don't have that stored, and I won't guess"; no attempts → no score; unknown topic → refused; secrets → blocked from memory.
• Every turn is traced: intent → Omega Memory recall → tool → optional local LLM rephrase (qwen3:1.7b via Ollama) → deterministic grounding verifier that rejects any added number/date/month.
• Proof: 18/18 end-to-end checks (`npm run eval`) plus Future AGI Agent Learning Kit `eval-task` artifact (passed, 0.8753).

Source code (MIT): https://github.com/Enendugodwin/memento
Run locally: npm install && npm start → http://127.0.0.1:8787 (default model: local Ollama qwen3:1.7b; or any OpenAI-compatible model via env).

Built with Future AGI Omega Memory and Agent Learning Kit.

#FutureAGI #OmegaMemory #SecurityPlus #CompTIA #AIagents #Hackathon #StudyCoach

**Tags:** Future AGI, Omega Memory, Security+, CompTIA Security+ SY0-701, AI agent memory, agentic AI, hackathon 2026, study coach, hallucination, grounded AI
