# YouTube upload kit — Memento demo

**Title (≤100 chars):** Memento — a Security+ study coach with trustworthy memory (Future AGI Hacks 2026 demo)

**Description:**

Memento is a persistent AI study coach for CompTIA Security+ SY0-701, built with Future AGI Omega Memory — designed so every learner-specific answer is grounded in a stored record, not guessed.

Built for Future AGI Hacks 2026 (Problem 06 · Open innovation · Track 02: Best agent that remembers).

• Remembers exam date, weakest area, learning style and study budget in Future AGI Omega Memory (FileMemoryStore, user-scoped) — a new chat greets you with what it knows, every claim citing the stored record.
• Decides what to do with new statements (CREATE / UPDATE / NOOP / DELETE / CLARIFY): tentative, relative or conflicting dates are clarified instead of guessed.
• Updates facts transactionally: "my exam moved to 5 March" writes revision 2, verifies it, then verifiably deletes the old record and logs the receipt.
• Forgets selectively with a verifiable deletion receipt (record id, deleted=true, verified=true, sha256) — gone in every new session.
• Quizzes your weakest area from a curated 29-question SY0-701 bank; mastery is arithmetic over recorded attempts only.
• Refuses to fabricate: no memory or no attempts → honest refusal; unknown topic → refused; secrets → blocked from memory; a different name on an existing profile is guarded.
• Every turn is traced: intent → memory decision → Omega Memory recall → tool → optional local LLM rephrase (qwen3:1.7b via Ollama) → deterministic grounding verifier that rejects added numbers/dates or ungrounded content words.
• Proof: 39/39 end-to-end checks (`npm run eval`) plus Future AGI Agent Learning Kit eval-task artifact (passed, 0.8787).
• Honest notes: in-app trace is application-level observability + Omega Memory operations, not a Future AGI cloud trace upload (platform access was waitlisted). Local demo identity is browser-chosen + a name guard, not an auth boundary. 29 questions is a curated bank, not an exhaustive exam simulator.

Source code (MIT): https://github.com/Enendugodwin/memento
Run locally: npm install && npm start → http://127.0.0.1:8787 (default model: local Ollama qwen3:1.7b; or any OpenAI-compatible model via env).

Built with Future AGI Omega Memory and Agent Learning Kit.

#FutureAGI #OmegaMemory #SecurityPlus #CompTIA #AIagents #Hackathon #StudyCoach

**Tags:** Future AGI, Omega Memory, Security+, CompTIA Security+ SY0-701, AI agent memory, agentic AI, hackathon 2026, study coach, grounding, memory lifecycle


## Uploaded
- Public URL: https://youtu.be/VW1_6HjtuuA (published Dec 29, 2026, 2:56, 1920x1080, 30 fps, H.264+AAC, -16.2 LUFS)
