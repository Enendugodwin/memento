/**
 * Pluggable LLM layer.
 *
 * Default: a local Ollama model (works offline, no API key). Any OpenAI-compatible
 * endpoint can be used instead via MEMENTO_LLM_BASE_URL / MEMENTO_LLM_MODEL / MEMENTO_LLM_API_KEY.
 *
 * The coach never lets the model invent facts: templates build a grounded DRAFT from
 * stored memories and verified notes, the LLM is only allowed to *rephrase* that draft,
 * and a deterministic verifier compares every number/date/month in the rewrite against
 * the draft. If verification fails, the draft is shipped unchanged.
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

function normTokens(s: string): Set<string> {
  const out = new Set<string>();
  for (const m of s.match(NUMBER_RE) ?? []) {
    out.add(m.replace(/,/g, ""));
    out.add(m.replace(/[,%]/g, ""));
  }
  for (const m of s.match(MONTH_RE) ?? []) out.add(m.slice(0, 3).toLowerCase());
  return out;
}

export interface VerifyResult {
  ok: boolean;
  reason?: string;
}

/** Every number/date/month in the candidate must already exist in the allowed grounded text. */
export function verifyGrounded(candidate: string, allowedText: string): VerifyResult {
  const c = candidate.trim();
  if (!c) return { ok: false, reason: "empty" };
  if (c.length > 700) return { ok: false, reason: "too long" };
  if (/```|as an ai language model|i cannot browse/i.test(c)) return { ok: false, reason: "disallowed content" };
  const allowed = normTokens(allowedText);
  for (const t of normTokens(c)) {
    if (!allowed.has(t)) return { ok: false, reason: `unsupported token: ${t}` };
  }
  // Reject newly introduced "I remember/I stored" claims if the draft never mentions memory...
  // (kept intentionally light: templates own the claims; the verifier guards numbers & dates)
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
        "STRICT RULES: (1) Use only facts, numbers, dates, names and claims that already appear in DRAFT or FACTS. " +
        "(2) Never add a number, date, percentage, score or promise that is not in DRAFT. " +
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
