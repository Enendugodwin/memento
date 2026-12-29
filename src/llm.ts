/**
 * Pluggable LLM layer.
 *
 * Default: a local Ollama model (works offline, no API key). Any OpenAI-compatible
 * endpoint can be used instead via MEMENTO_LLM_BASE_URL / MEMENTO_LLM_MODEL / MEMENTO_LLM_API_KEY.
 *
 * The coach never lets the model invent facts: templates build a grounded DRAFT from
 * stored memories and verified notes, the LLM is only allowed to *rephrase* that draft,
 * and a deterministic verifier compares every number/date/month AND every content word in
 * the rewrite against the draft (stemmed; small conversational allowlist). If verification
 * fails, the draft is shipped unchanged.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmInfo {
  provider: "ollama" | "openai";
  model: string;
  baseUrl: string;
}

export function llmInfo(): LlmInfo {
  if (process.env.MEMENTO_LLM_BASE_URL && process.env.MEMENTO_LLM_MODEL) {
    return {
      provider: "openai",
      model: process.env.MEMENTO_LLM_MODEL,
      baseUrl: process.env.MEMENTO_LLM_BASE_URL.replace(/\/$/, ""),
    };
  }
  return {
    provider: "ollama",
    model: process.env.MEMENTO_OLLAMA_MODEL ?? "qwen3:1.7b",
    baseUrl: (process.env.MEMENTO_OLLAMA_URL ?? "http://127.0.0.1:11434").replace(/\/$/, ""),
  };
}

export interface LlmResult {
  ok: boolean;
  text: string;
  model: string;
  ms: number;
  error?: string;
}

export async function llmChat(messages: ChatMessage[], opts: { maxTokens?: number; temperature?: number; timeoutMs?: number } = {}): Promise<LlmResult> {
  const cfg = llmInfo();
  const maxTokens = opts.maxTokens ?? 160;
  const temperature = opts.temperature ?? 0.2;
  const t0 = Date.now();
  const timeout = opts.timeoutMs ?? 25_000;

  try {
    if (cfg.provider === "openai") {
      const key = process.env.MEMENTO_LLM_API_KEY ?? process.env.OPENAI_API_KEY ?? "";
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model: cfg.model, messages, temperature, max_tokens: maxTokens }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) return { ok: false, text: "", model: cfg.model, ms: Date.now() - t0, error: `HTTP ${res.status}` };
      const data: any = await res.json();
      const text = String(data?.choices?.[0]?.message?.content ?? "").trim();
      return { ok: !!text, text, model: cfg.model, ms: Date.now() - t0, ...(text ? {} : { error: "empty response" }) };
    }

    // Ollama native /api/chat with think:false — small local models answer well under a few seconds this way.
    const res = await fetch(`${cfg.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        stream: false,
        think: false,
        keep_alive: "30m",
        options: { temperature, num_predict: maxTokens },
      }),
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) return { ok: false, text: "", model: cfg.model, ms: Date.now() - t0, error: `HTTP ${res.status}` };
    const data: any = await res.json();
    const text = String(data?.message?.content ?? "").trim();
    return { ok: !!text, text, model: cfg.model, ms: Date.now() - t0, ...(text ? {} : { error: "empty response" }) };
  } catch (e: any) {
    return { ok: false, text: "", model: cfg.model, ms: Date.now() - t0, error: e?.name === "TimeoutError" ? "timeout" : String(e?.message ?? e).slice(0, 120) };
  }
}

// ── deterministic grounding verifier ─────────────────────────────────────────
const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/gi;
const NUMBER_RE = /\d+(?:[.,]\d+)*%?/g;

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "has", "you", "your", "yours", "are", "was", "were",
  "will", "would", "can", "could", "should", "not", "but", "all", "any", "its", "they", "them", "their", "there",
  "here", "then", "than", "what", "when", "where", "which", "who", "how", "why", "into", "onto", "over", "under",
  "about", "after", "before", "between", "during", "again", "further", "once", "only", "just", "also", "very", "too",
  "more", "most", "some", "such", "each", "every", "other", "another", "been", "being", "does", "did", "doing",
  "done", "had", "having", "our", "ours", "out", "off", "own", "same", "so", "up", "down", "in", "on", "at", "to",
  "of", "an", "is", "be", "as", "by", "or", "if", "it", "we", "he", "she", "his", "her", "him", "me", "my", "i", "us",
]);
// Conversational words that carry no new factual propositions about the learner.
const CONVO_ALLOW = new Set([
  "memento", "coach", "glad", "happy", "sure", "okay", "fine", "really", "still", "going", "keep", "keeping", "work",
  "working", "help", "helps", "helping", "ready", "great", "nice", "noted", "question", "questions", "quiz", "quizzes",
  "practice", "session", "sessions", "let", "lets", "focus", "focusing", "tailor", "tailored", "strengthen",
  "strengthening", "support", "supporting", "next", "now", "good", "perfect", "exactly", "confirmed", "welcome",
  "goodbye", "using", "use", "based", "stored", "remember", "remembering", "remembers", "make", "sure", "know",
]);

function normTokens(s: string): Set<string> {
  const out = new Set<string>();
  for (const m of s.match(NUMBER_RE) ?? []) {
    out.add(m.replace(/,/g, ""));
    out.add(m.replace(/[,%]/g, ""));
  }
  for (const m of s.match(MONTH_RE) ?? []) out.add(m.slice(0, 3).toLowerCase());
  return out;
}

function stem(w: string): string {
  return w.replace(/['’]s$/, "").slice(0, 5);
}

function contentWords(s: string): string[] {
  return (s.toLowerCase().match(/[a-z][a-z'’-]{2,}/g) ?? []).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

export interface VerifyResult {
  ok: boolean;
  reason?: string;
}

/**
 * Strict grounding check for LLM rewrites. A rewrite is accepted only if:
 *  - every number/date/month token already exists in the grounded text (or facts), AND
 *  - every content word (stemmed) already exists in the grounded text, is a known
 *    conversational filler, or is a simple morphological variant / substring of an allowed word.
 * This blocks unsupported qualitative additions such as "network security" or "because you find it difficult".
 */
export function verifyGrounded(candidate: string, allowedText: string): VerifyResult {
  const c = candidate.trim();
  if (!c) return { ok: false, reason: "empty" };
  if (c.length > 700) return { ok: false, reason: "too long" };
  if (/```|as an ai language model|i cannot browse/i.test(c)) return { ok: false, reason: "disallowed content" };

  const allowedNums = normTokens(allowedText);
  for (const t of normTokens(c)) {
    if (!allowedNums.has(t)) return { ok: false, reason: `unsupported token: ${t}` };
  }

  const allowedLower = allowedText.toLowerCase();
  const allowedStems = new Set(contentWords(allowedText).map(stem));
  const allowedWords = new Set(contentWords(allowedText));
  for (const w of contentWords(c)) {
    if (CONVO_ALLOW.has(w)) continue;
    if (allowedWords.has(w) || allowedStems.has(stem(w))) continue;
    if (w.length >= 5 && (allowedLower.includes(w) || [...allowedWords].some((a) => a.length >= 5 && (a.includes(w) || w.includes(a))))) continue;
    return { ok: false, reason: `unsupported content word: ${w}` };
  }
  return { ok: true };
}

export interface GroundedFact {
  label: string;
  display: string;
  content: string;
}

export interface PolishResult {
  text: string;
  llm: {
    attempted: boolean;
    ok: boolean;
    used: boolean;
    verified: boolean;
    model: string;
    ms: number;
    reason?: string;
  };
}

/**
 * Rewrite a grounded draft into warmer coach language, then verify it.
 * Falls back to the exact draft if the model is offline, slow, or invents anything.
 */
export async function polishGrounded(args: { draft: string; facts: GroundedFact[]; userMessage: string }): Promise<PolishResult> {
  const cfg = llmInfo();
  const draft = args.draft.trim();
  if (process.env.MEMENTO_POLISH === "0") {
    return { text: draft, llm: { attempted: false, ok: false, used: false, verified: false, model: cfg.model, ms: 0, reason: "disabled" } };
  }
  const factLines = args.facts.length ? args.facts.map((f) => `- ${f.label}: ${f.display} — ${f.content}`).join("\n") : "- (none)";
  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        "You are Memento, a warm and precise study coach for CompTIA Security+. Rewrite the DRAFT reply so it sounds natural and encouraging. " +
        "STRICT RULES: (1) Use only words, facts, numbers, dates, names and claims that already appear in DRAFT or FACTS. " +
        "(2) Never add a number, date, percentage, score, new topic, new adjective or new reason that is not in DRAFT. " +
        "(3) If DRAFT says something is unknown or not stored, keep that honesty. " +
        "(4) Keep roughly the same length, plain text, no markdown headings or emojis, at most 3 short sentences. Return only the rewritten reply.",
    },
    { role: "user", content: `FACTS:\n${factLines}\n\nUSER SAID: ${args.userMessage}\n\nDRAFT:\n${draft}` },
  ];
  const res = await llmChat(messages, { maxTokens: 190, temperature: 0.25 });
  if (!res.ok) {
    return { text: draft, llm: { attempted: true, ok: false, used: false, verified: false, model: cfg.model, ms: res.ms, reason: res.error } };
  }
  const allowed = [draft, ...args.facts.map((f) => `${f.label} ${f.display} ${f.content}`)].join("\n");
  const check = verifyGrounded(res.text, allowed);
  if (!check.ok) {
    return { text: draft, llm: { attempted: true, ok: true, used: false, verified: false, model: cfg.model, ms: res.ms, reason: `rejected: ${check.reason}` } };
  }
  return { text: res.text, llm: { attempted: true, ok: true, used: true, verified: true, model: cfg.model, ms: res.ms } };
}
