/**
 * Memento's coach orchestrator.
 *
 * Flow per turn: secret guard → intent → memory recall (Omega Memory) → tools (memory write /
 * verifiable forget / quiz / progress) → grounded DRAFT → optional LLM rephrase →
 * deterministic verifier → reply + citations + trace.
 *
 * The LLM can only rephrase a draft that was already built from stored records and verified
 * question-bank content. Every number/date/month and every content word in its rewrite is
 * checked against the draft (stemmed); ungrounded additions are rejected and the draft ships.
 */
import fs from "node:fs";
import path from "node:path";
import {
  DATA_DIR, activityFor, clearActivity, citationOf, daysUntil, extractDates, forgetEverything, forgetFacts,
  formatExamDate, getFact, listFacts, logBlocked, parseExamDate, recall, redactSecrets, resolveForgetTargets,
  screenSecret, titleCase, upsertFact,
} from "./memory.ts";
import type { ActivityEntry, Citation, Fact, FactKey } from "./memory.ts";
import { DOMAINS, DOMAIN_BY_ID, QUESTIONS, questionById, resolveArea } from "./quizbank.ts";
import type { DomainId, Question } from "./quizbank.ts";
import { clearProgress, pickQuestion, recordAttempt, summaryFor } from "./progress.ts";
import type { ProgressSummary } from "./progress.ts";
import { llmInfo, polishGrounded } from "./llm.ts";
import type { PolishResult } from "./llm.ts";

// ── types ────────────────────────────────────────────────────────────────────
export interface TraceStep {
  kind: string;
  label: string;
  detail?: string;
  ok?: boolean;
  ms?: number;
}

export interface Trace {
  turnId: string;
  at: string;
  user: string;
  intent: string;
  steps: TraceStep[];
  ms: number;
}

export interface QuizPayload {
  questionId: string;
  domain: DomainId;
  domainName: string;
  topic: string;
  question: string;
  options: string[];
  reason: string;
}

export interface QuizResultPayload {
  questionId: string;
  choice: number;
  answer: number;
  correct: boolean;
  correctOption: string;
  explanation: string;
  reference: string;
  domainName: string;
  mastery: { correct: number; attempted: number; pct: number };
}

export interface CoachReply {
  text: string;
  citations: Citation[];
  quiz?: QuizPayload;
  quizResult?: QuizResultPayload;
  receipts?: NonNullable<ActivityEntry["receipt"]>[];
  llm?: PolishResult["llm"];
  memoryChanged?: boolean;
  trace: Trace;
}

interface SessionState {
  key: string;
  startedAt: string;
  messages: { role: "user" | "assistant"; content: string; at: string }[];
  activeQuiz?: { questionId: string; askedAt: string };
}

const sessions = new Map<string, SessionState>();
const TRACES_FILE = path.join(DATA_DIR, "traces.json");

function getSession(userId: string, sessionId: string): SessionState {
  const key = `${userId}:${sessionId}`;
  let s = sessions.get(key);
  if (!s) {
    s = { key, startedAt: new Date().toISOString(), messages: [] };
    sessions.set(key, s);
  }
  return s;
}

function readTraces(): Record<string, Trace[]> {
  try {
    return JSON.parse(fs.readFileSync(TRACES_FILE, "utf8"));
  } catch {
    return {};
  }
}

export function tracesFor(userId: string): Trace[] {
  return readTraces()[userId] ?? [];
}

function saveTrace(userId: string, trace: Trace): void {
  const all = readTraces();
  all[userId] = [trace, ...(all[userId] ?? [])].slice(0, 25);
  fs.writeFileSync(TRACES_FILE, JSON.stringify(all, null, 2));
}

function clearTraces(userId: string): void {
  const all = readTraces();
  delete all[userId];
  fs.writeFileSync(TRACES_FILE, JSON.stringify(all, null, 2));
}

// ── intent parsing ───────────────────────────────────────────────────────────
export type Intent =
  | { type: "forget"; target: string }
  | { type: "set_exam_date"; date: string | null; raw: string }
  | { type: "recall_exam" }
  | { type: "recall_all" }
  | { type: "recall_fact"; key: FactKey }
  | { type: "set_weak"; area: string }
  | { type: "set_strong"; area: string }
  | { type: "remove_weak"; area: string }
  | { type: "set_style"; style: "concise" | "detailed" | "examples" | "quiz-first" }
  | { type: "set_minutes"; minutes: number }
  | { type: "set_name"; name: string; soft?: boolean }
  | { type: "start_quiz"; areaText?: string }
  | { type: "stop_quiz" }
  | { type: "answer_quiz"; choice: number }
  | { type: "progress" }
  | { type: "plan" }
  | { type: "explain"; topic: string }
  | { type: "greeting" }
  | { type: "help" }
  | { type: "thanks" }
  | { type: "general" };

const LETTER_INDEX: Record<string, number> = { a: 0, b: 1, c: 2, d: 3 };
const LETTERS = ["A", "B", "C", "D"];

export function parseIntent(raw: string, activeQuiz: boolean): Intent {
  const msg = raw.trim().replace(/\s+/g, " ");
  const m = msg.toLowerCase();
  if (!msg) return { type: "general" };

  // help
  if (/^(help|commands|what can you do|how do you work|what are you)\??!?$/i.test(m)) return { type: "help" };

  // forget / erase — includes polite and indirect requests ("I no longer want you keeping my exam info")
  const forgetLike =
    /^(?:please\s+|ok(?:ay)?[, ]+|actually[, ]+)?(?:can you\s+|could you\s+)?(?:forget|erase|delete|remove|wipe|clear)\b/i.test(msg) ||
    /\b(?:forget|erase|delete|remove|wipe)\s+(?:my|that|this|everything|all|about|the|what)\b/i.test(msg) ||
    /\b(?:don'?t|do not)\s+remember\b/i.test(msg) ||
    /\b(?:no longer|don'?t|do not|stop)\s+(?:want|need)?\s*(?:you\s+)?(?:keeping|storing|remembering|tracking|holding)\b/i.test(msg) ||
    /\bno longer want you (?:to )?(?:keep|store|remember|know|have)\b/i.test(msg);
  if (forgetLike && !/\b(?:question|quiz|option|answer)\b/i.test(m)) {
    let target = "";
    if (/\b(?:everything|all(?:\s+of)?(?:\s+my)?(?:\s+memor(?:y|ies)|\s+data|\s+facts)?|my memory|all about me|nothing)\b/i.test(m)) target = "all";
    else if (/\bexam\b|\btest date\b|\bdate\b|\bexam information\b|\bexam info\b/i.test(m)) target = "exam_date";
    else if (/\bweak/i.test(m)) target = "weak_area";
    else if (/\bstrong/i.test(m)) target = "strong_area";
    else if (/\b(?:study|learning)\s+preferences?\b|\bpreferences?\b/i.test(m)) target = "preferences";
    else if (/\bstyle\b|\bprefer/i.test(m)) target = "explanation_style";
    else if (/\bminutes\b|\bstudy (?:time|budget)\b|\bbudget\b/i.test(m)) target = "daily_minutes";
    else if (/\bname\b/i.test(m)) target = "name";
    else if (/\bfirst (?:thing|fact|memory|item)\b/i.test(m)) target = "first";
    if (!target) {
      const mm = msg.match(/(?:forget|erase|delete|remove|wipe|clear)\s+(?:about\s+|that\s+|the\s+)?(.+?)(?:\s+please)?[.!?]*$/i);
      target = (mm?.[1] ?? "").trim().replace(/^(?:my|that|this|the)\s+/i, "");
      if (!target) return { type: "help" };
    }
    return { type: "forget", target };
  }

  // exam date — recall ("when is my exam", "what's my exam date", "do you remember my exam")
  if (/^(?:when(?:'s| is| are)?|what(?:'s| is)\s+(?:the\s+)?(?:date|day|exam|test)|whats)\b.*\b(?:exam|test)\b/i.test(m) ||
      /^(?:do you (?:know|remember)|remind me|tell me)\b.*\b(?:exam|test)\b/i.test(m) ||
      /^(?:do you remember|what(?:'s| is))\s+(?:my|the)\s+(?:exam|test)(?:\s+date)?\s*\??$/i.test(m) ||
      /^(?:when|what)\s+is\s+(?:my|the)\s+(?:exam|test)(?:\s+date)?\s*\??$/i.test(m)) {
    return { type: "recall_exam" };
  }
  // exam date — set / update ("moved my exam to", "has been pushed back to", ...)
  const examSetMove = msg.match(/^(?:ok(?:ay)?[, ]+|actually[, ]+|so[, ]+)?(?:i\s+)?(?:moved?|changed?|rescheduled?|pushed?|shifted?|brought|postponed?|delayed?|pushed back|brought forward|moved forward|pushed forward)\s+(?:my|the)?\s*(?:exam|test)(?:\s+date)?\s+(?:back\s+|forward\s+)?to\s+(.+?)[.!]*$/i);
  if (examSetMove) {
    const tail = examSetMove[1].replace(/\b(?:please|now)\b/gi, "").trim();
    return { type: "set_exam_date", date: parseExamDate(tail), raw: tail };
  }
  const examSet = msg.match(/^(?:ok(?:ay)?[, ]+|actually[, ]+|so[, ]+)?(?:i\s+(?:have|will take|am taking|will sit|am sitting|'m taking)\s+)?(?:my|the)?\s*(?:exam|test)(?:\s+date)?\s*(?:might be|may be|could be|will probably be|is probably|is maybe|is|was|=|:|will be|is now|now|has been (?:moved|rescheduled|changed|pushed|postponed|delayed|shifted|brought)(?: back| forward)? to|has been (?:moved|rescheduled|changed|pushed|postponed|delayed|shifted)|has (?:moved|rescheduled|changed|pushed|postponed|delayed|shifted)(?: back| forward)? to|has (?:moved|rescheduled|changed|pushed|postponed|delayed|shifted)|(?:moved|rescheduled|changed|pushed|postponed|delayed|shifted)(?: back| forward)? to|moved|changed|rescheduled|on|for|set for|set to|is in)\s+(.+?)[.!]*$/i);
  if (examSet) {
    const tail = examSet[1].replace(/^(?:on|for|the)\s+/i, "").replace(/\b(?:please|now)\b/gi, "").trim();
    return { type: "set_exam_date", date: parseExamDate(tail), raw: tail };
  }
  const examPostponed = msg.match(/^(?:ok(?:ay)?[, ]+|actually[, ]+|so[, ]+)?(?:my|the)?\s*(?:exam|test)(?:\s+date)?\s+(?:has been\s+|was\s+|is\s+)?(?:pushed back|postponed|delayed|moved forward|brought forward|pushed forward|moved|rescheduled|changed)\s+(?:until|to|for)\s+(.+?)[.!]*$/i);
  if (examPostponed) {
    const tail = examPostponed[1].trim();
    return { type: "set_exam_date", date: parseExamDate(tail), raw: tail };
  }
  const examTaking = msg.match(/^(?:i\s+)?(?:am\s+|'m\s+)?taking\s+(?:the\s+|my\s+)?(?:exam|test)\s+(?:on\s+)?(.+?)[.!]*$/i);
  if (examTaking) {
    const tail = examTaking[1].trim();
    return { type: "set_exam_date", date: parseExamDate(tail), raw: tail };
  }

  // recall everything
  if (/what do you (?:know|remember)(?: about me)?|what have you (?:learned|remembered)|what(?:'s| is) in (?:your )?memory|do you remember me|tell me about myself|show (?:me )?(?:my|your) memory|my profile/i.test(m)) {
    return { type: "recall_all" };
  }
  if (/what(?:'s| is) my name|do you (?:know|remember) my name/i.test(m)) return { type: "recall_fact", key: "name" };

  // greetings / thanks
  if (/^(?:hi|hello|hey|yo|hiya|howdy|good (?:morning|afternoon|evening)|how are you)(?: there| memento)?[!. ]*$/i.test(m)) return { type: "greeting" };
  if (/^(?:thanks|thank you|cheers|nice|great|awesome|perfect|got it)\b/i.test(m)) return { type: "thanks" };

  // name
  const nameM = msg.match(/^(?:my name is|call me|i'?m called)\s+([A-Za-z][A-Za-z .'-]{1,28}?)[.!]*$/i);
  if (nameM) return { type: "set_name", name: titleCase(nameM[1]) };

  // study minutes
  const minsM = msg.match(/(?:study|have|can do|budget|available|spend)\D{0,25}(\d{1,3})\s*(?:min|minutes)/i);
  if (minsM) return { type: "set_minutes", minutes: Number(minsM[1]) };

  // explanation / learning style preference
  const wantsQuizFirst = /\b(?:ask me questions|questions? instead of (?:explaining|telling)|quiz me (?:more|first)|test me (?:more|first)|active recall)\b/i.test(m);
  const styleCue = /(?:keep (?:it|answers?|explanations?)|prefer|style|answers? (?:should be|short|brief|concise|detailed)|explain (?:things|answers|concepts)? ?(?:in a|with|using|more))\b/i.test(m) ||
    /^(?:be|talk|write) (?:more )?(?:concise|brief|short|detailed)/i.test(m) || wantsQuizFirst;
  if (styleCue) {
    if (wantsQuizFirst) return { type: "set_style", style: "quiz-first" };
    if (/\b(?:examples?|example-first|with examples?)\b/i.test(m)) return { type: "set_style", style: "examples" };
    if (/\b(?:detailed|in detail|in depth|thorough|deeper)\b/i.test(m)) return { type: "set_style", style: "detailed" };
    if (/\b(?:short|brief|concise|simple|quick|to the point)\b/i.test(m)) return { type: "set_style", style: "concise" };
  }

  // "not weak at X anymore"
  const noLonger = msg.match(/^(?:ok(?:ay)?[, ]+|actually[, ]+)?(?:i'?m|i am|im)\s+(?:no longer|not)\s+(?:weak|struggling|bad|shaky)(?:\s+(?:at|in|with|on))?\s+(.+?)(?:\s+anymore)?[.!]*$/i);
  if (noLonger) return { type: "remove_weak", area: noLonger[1].trim() };

  // strong area
  const strongM = msg.match(/^(?:ok(?:ay)?[, ]+|actually[, ]+)?(?:i'?m|i am|im)\s+(?:now\s+)?(?:good|strong|confident|solid|comfortable|great|better)\s+(?:at|in|with|on)\s+(.+?)[.!]*$/i);
  if (strongM) return { type: "set_strong", area: strongM[1].trim() };

  // weak area — several natural phrasings
  const weakM = msg.match(/^(?:ok(?:ay)?[, ]+|actually[, ]+)?(?:i'?m|i am|im)\s+(?:still\s+)?(?:(?:the\s+)?weakest|weak|bad|struggling|shaky|not good)\s*(?:at|in|with|on)?\s+(.+?)[.!]*$/i);
  if (weakM) return { type: "set_weak", area: weakM[1].trim() };
  const weakM2 = msg.match(/^(?:my|the)\s+weakest\s+(?:area|topic|domain|subject)?\s*(?:is|are)\s+(.+?)[.!]*$/i);
  if (weakM2) return { type: "set_weak", area: weakM2[1].trim() };
  const weakM3 = msg.match(/^(.+?)\s+is where i (?:keep )?(?:lose|losing|struggle|struggling|suck|am weak|need help|fall short|get stuck)/i);
  if (weakM3) return { type: "set_weak", area: weakM3[1].trim() };
  const weakM4 = msg.match(/^i\s+(?:keep losing|struggle|struggling|suck|need help|am weak|get stuck)\s+(?:with|in|on|at)?\s*(.+?)[.!]*$/i);
  if (weakM4) return { type: "set_weak", area: weakM4[1].trim() };
  const weakM5 = msg.match(/^i(?:'m| am)\s+not\s+(?:good|great|comfortable|confident)\s+(?:at|with|in|on)\s+(.+?)[.!]*$/i);
  if (weakM5) return { type: "set_weak", area: weakM5[1].trim() };

  // self-introduction ("Hi, I'm Ada." / "I'm Ada and I'm preparing for Security+.") — explicit "my name is / call me" was handled above
  {
    const intro = msg.match(/^(?:(?:hi|hello|hey)[,! ]+)?(?:i'?m|i am)\s+([A-Za-z][a-zA-Z'-]{1,20})(?=$|[\s,.!])(.*)$/i);
    if (intro) {
      const name = intro[1];
      const notNames = new Set(["weak", "strong", "ready", "good", "bad", "struggling", "taking", "studying", "preparing", "working", "not", "still", "now", "so", "very", "really", "fine", "ok", "okay", "here", "going", "on", "at", "using", "trying", "learning", "reviewing", "behind", "ahead", "back", "confused", "stuck", "interested", "planning", "aiming", "sitting", "thinking", "done", "finished", "a", "an", "the", "just", "also", "currently", "about", "almost", "always", "already", "sorry", "sure", "afraid", "happy", "glad", "curious", "worried", "nervous", "excited", "tired", "busy", "free", "back"]);
      const capitalised = name[0] && name[0] === name[0].toUpperCase() && name[0] !== name[0].toLowerCase();
      if (capitalised && !notNames.has(name.toLowerCase())) {
        return { type: "set_name", name, soft: true };
      }
    }
  }

  // study plan (before progress/questions)
  if (/what should i (?:study|do|focus on|revise)|study plan|plan (?:my|a|the) (?:session|study)|where do i start|what next|make me a plan|give me a plan/i.test(m)) {
    return { type: "plan" };
  }

  // progress questions (after "I'm weakest at X" above)
  if (/how am i doing|how(?:'s| is) my (?:progress|prep|preparation)|my (?:progress|score|scores|mastery|stats)|how ready|am i ready|what(?:'s| is) my (?:progress|score|scores|mastery|weakest(?: area| domain| topic)?|strongest(?: area| domain| topic)?)|weakest (?:area|domain|topic)|strongest (?:area|domain|topic)/i.test(m)) {
    return { type: "progress" };
  }

  // stop quiz
  if (/^(?:stop|quit|end|exit|cancel)(?: the)? quiz/i.test(m) || /^(?:stop|quit|end|exit|cancel)$/i.test(m)) return { type: "stop_quiz" };

  // start quiz
  if (/\b(?:quiz|test me|practice(?:\s+(?:questions?|test))?|ask me (?:a )?question|give me (?:a )?question|next question|start (?:a )?quiz|another question)\b/i.test(m)) {
    const areaM = msg.match(/\b(?:on|about|for|in)\s+(.+?)[?.!]*$/i);
    const areaText = areaM ? areaM[1].replace(/^(?:the|my)\s+/i, "").trim() : undefined;
    return { type: "start_quiz", areaText: areaText && resolveArea(areaText) ? areaText : resolveArea(msg) ? msg : undefined };
  }

  // answer to an active quiz
  if (activeQuiz) {
    const letter = msg.match(/^(?:(?:my\s+)?answer\s*(?:is)?\s*)?([a-d])[.)]?$/i);
    if (letter) return { type: "answer_quiz", choice: LETTER_INDEX[letter[1].toLowerCase()] };
    const num = msg.match(/^(?:option\s*|#)?([1-4])[.)]?$/i);
    if (num) return { type: "answer_quiz", choice: Number(num[1]) - 1 };
  }

  // explain a study topic from the verified notes
  const explainM = msg.match(/^(?:explain|what is|what are|define|tell me about|difference between)\s+(.+?)[?.!]*$/i);
  if (explainM) return { type: "explain", topic: explainM[1].trim() };

  return { type: "general" };
}

// ── helpers ──────────────────────────────────────────────────────────────────
function citationsFrom(facts: Fact[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const f of facts) {
    if (!seen.has(f.id)) {
      seen.add(f.id);
      out.push(citationOf(f));
    }
  }
  return out;
}

function shortId(id: string): string {
  return id.replace(/^mem_/, "").slice(0, 8);
}

const EXPLAIN_STOP = new Set(["the", "and", "for", "what", "about", "with", "from", "that", "this", "rule", "rules", "explain", "define", "tell", "difference", "between", "does", "work", "mean", "meaning", "concept", "concepts"]);

function findExplainQuestion(topic: string): Question | null {
  const t = topic.toLowerCase().trim();
  const tokens = t.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !EXPLAIN_STOP.has(w));
  const resolved = resolveArea(topic);
  if (!tokens.length && !resolved?.topic) return null;
  let best: { q: Question; score: number } | null = null;
  for (const q of QUESTIONS) {
    let score = 0;
    const hay = `${q.topic.replace(/-/g, " ")} ${q.question} ${q.explanation}`.toLowerCase();
    for (const tok of tokens) if (hay.includes(tok)) score += 2;
    if (resolved?.topic && q.topic === resolved.topic) score += 6;
    else if (resolved && q.domain === resolved.domain) score += 1;
    if (q.topic.replace(/-/g, " ").includes(t) || t.includes(q.topic.replace(/-/g, " "))) score += 4;
    if (!best || score > best.score) best = { q, score };
  }
  return best && best.score >= 2 ? best.q : null;
}

function quizPayload(q: Question, reason: string): QuizPayload {
  return {
    questionId: q.id,
    domain: q.domain,
    domainName: DOMAIN_BY_ID[q.domain].name,
    topic: q.topic,
    question: q.question,
    options: q.options,
    reason,
  };
}

function matchOptionText(q: Question, msg: string): number | null {
  const s = msg.trim().toLowerCase();
  for (let i = 0; i < q.options.length; i++) {
    const opt = q.options[i].toLowerCase();
    if (s === opt || (s.length >= 8 && opt.includes(s)) || (s.length >= 12 && s.includes(opt))) return i;
  }
  return null;
}

// ── welcome (used by state + greeting) ──────────────────────────────────────
export async function buildWelcome(userId: string): Promise<{ text: string; citations: Citation[] }> {
  const facts = await listFacts(userId);
  const summary = summaryFor(userId);
  if (!facts.length) {
    return {
      text:
        "Hi, I'm Memento — a Security+ study coach with a memory that survives every new chat. " +
        "Tell me your exam date, the area you find hardest, or ask me to quiz you. " +
        "I only claim what I have stored or verified — if I don't know, I'll say so.",
      citations: [],
    };
  }
  const name = facts.find((f) => f.key === "name");
  const parts: string[] = [];
  const exam = facts.find((f) => f.key === "exam_date");
  const weak = facts.find((f) => f.key === "weak_area");
  if (exam) parts.push(`your exam is on ${exam.display}`);
  if (weak) parts.push(`your weakest area is ${weak.display}`);
  const others = facts.filter((f) => f.key !== "name" && f.key !== "exam_date" && f.key !== "weak_area");
  for (const f of others) parts.push(`${f.label.toLowerCase()} is ${f.display}`);
  const lead = name ? `Welcome back, ${name.value}.` : "Welcome back.";
  const memoryLine = parts.length ? ` I remember: ${parts.join("; ")}.` : "";
  const progressLine = summary.totalAttempts
    ? ` Your quiz record is ${summary.totalCorrect}/${summary.totalAttempts} correct${summary.weakest ? `, with ${summary.weakest.name} as the weakest so far` : ""}.`
    : " I haven't quizzed you yet, so I have no scores for you.";
  const next = weak ? ` Want a question on ${weak.display}?` : " Want me to start a quiz?";
  return { text: `${lead}${memoryLine}${progressLine}${next}`, citations: citationsFrom(facts) };
}

// ── main turn handler ────────────────────────────────────────────────────────
export async function handleTurn(args: { userId: string; sessionId: string; message: string }): Promise<CoachReply> {
  const t0 = Date.now();
  const userId = args.userId.trim() || "learner";
  const sessionId = args.sessionId || "default";
  const message = args.message.trim();
  // Screen secrets BEFORE anything is persisted: traces and session history only ever see the redacted text.
  const safeMessage = redactSecrets(message);
  const session = getSession(userId, sessionId);
  const trace: Trace = {
    turnId: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    user: safeMessage,
    intent: "unknown",
    steps: [],
    ms: 0,
  };
  const step = (s: TraceStep) => {
    trace.steps.push(s);
  };
  session.messages.push({ role: "user", content: safeMessage, at: new Date().toISOString() });

  const intent = parseIntent(message, !!session.activeQuiz);
  trace.intent = intent.type;
  step({ kind: "intent", label: `intent: ${intent.type}`, detail: JSON.stringify(intent).slice(0, 160), ok: true });

  const reply: CoachReply = { text: "", citations: [], trace };
  let doPolish = true;

  try {
    const secretReason = screenSecret(message);
    if (secretReason) {
      trace.intent = "blocked_secret";
      logBlocked(userId, "secret in message", secretReason);
      step({ kind: "guard", label: "secret screening blocked a write", detail: secretReason, ok: true });
      reply.text = secretReason;
      doPolish = false;
    } else {
      // Recall facts for grounding; trace Omega Memory's actual search for the message.
      const facts = await listFacts(userId);
      const hits = await recall(userId, message, 6);
      step({
        kind: "memory.recall",
        label: "Omega Memory recall",
        detail: `${facts.length} fact${facts.length === 1 ? "" : "s"} in scope · ${hits.length} search hit${hits.length === 1 ? "" : "s"} for this message · ${facts.length} record${facts.length === 1 ? "" : "s"} loaded as grounding context`,
        ok: true,
      });

      const byKey = (k: FactKey) => facts.find((f) => f.key === k);
      const summary = summaryFor(userId);

      const scoreActiveQuiz = (choice: number): void => {
        doPolish = false;
        const active = session.activeQuiz;
        const q = active ? questionById(active.questionId) : undefined;
        if (!active || !q) {
          reply.text = "There's no active question right now. Say \"quiz me\" to start one.";
          return;
        }
        const correct = choice === q.answer;
        const attempts = recordAttempt(userId, q, correct);
        session.activeQuiz = undefined;
        const mine = attempts.filter((a) => a.domain === q.domain);
        const right = mine.filter((a) => a.correct).length;
        const pct = Math.round((right / mine.length) * 100);
        const payload: QuizResultPayload = {
          questionId: q.id,
          choice,
          answer: q.answer,
          correct,
          correctOption: `${LETTERS[q.answer]}. ${q.options[q.answer]}`,
          explanation: q.explanation,
          reference: q.reference,
          domainName: DOMAIN_BY_ID[q.domain].name,
          mastery: { correct: right, attempted: mine.length, pct },
        };
        reply.quizResult = payload;
        reply.text = correct
          ? `Correct — ${q.explanation} (${q.reference}.) Your ${DOMAIN_BY_ID[q.domain].short} record is now ${right}/${mine.length} (${pct}%).`
          : `Not quite — the answer is ${payload.correctOption}. ${q.explanation} (${q.reference}.) Your ${DOMAIN_BY_ID[q.domain].short} record is now ${right}/${mine.length} (${pct}%).`;
        step({ kind: "quiz.score", label: "answer scored", detail: `${q.id} · choice=${LETTERS[choice]} · ${correct ? "correct" : "incorrect"} · ${right}/${mine.length} (${pct}%)`, ok: correct });
      };

      switch (intent.type) {
        case "help": {
          doPolish = false;
          reply.text =
            "I'm Memento — a Security+ coach that remembers you across sessions. Things you can say:\n" +
            "• \"My exam is on 20 January 2027\" — I'll store it and count down.\n" +
            "• \"I'm weakest at cryptography\" — I'll bias quizzes there.\n" +
            "• \"Quiz me\" — I'll ask from your weakest area or the least-tested domain.\n" +
            "• \"How am I doing?\" — scores computed only from your recorded answers.\n" +
            "• \"What do you know about me?\" — every claim cites the memory it came from.\n" +
            "• \"Forget my exam date\" — verifiable deletion with a receipt.\n" +
            "I never make up a score, date or fact: memory lives in Future AGI Omega Memory, quiz content comes from a curated SY0-701 bank, and an LLM may only rephrase a grounded draft (checked before sending).";
          break;
        }

        case "greeting": {
          const w = await buildWelcome(userId);
          reply.text = w.text;
          reply.citations = w.citations;
          break;
        }

        case "thanks": {
          reply.text = summary.totalAttempts ? "Anytime. Say \"quiz me\" when you want the next question." : "Anytime. Tell me your exam date or weakest area whenever you're ready.";
          break;
        }

        case "set_exam_date": {
          const current = byKey("exam_date");
          const existingTxt = current ? `existing active value is ${current.display}` : "no active exam date";
          // Decision layer: refuse hedged / ambiguous statements instead of guessing or overwriting.
          if (/\b(?:might|maybe|probably|possibly|perhaps|not sure|unsure|thinking about|tentative)\b/i.test(message) && !/\b(?:confirmed|definitely|sure it'?s|it is)\b/i.test(message)) {
            step({ kind: "memory.decision", label: "CLARIFY — hedged statement not stored", detail: `target=exam_date · ${existingTxt} · proposed="${intent.raw}" · confidence=low`, ok: true });
            reply.text = `That sounds tentative, so I won't store it as a fact${current ? ` — your exam is still ${current.display}` : ""}. Tell me the confirmed date (for example "My exam is on 5 March 2027") and I'll remember it.`;
            break;
          }
          const foundDates = extractDates(intent.raw);
          if (foundDates.length > 1) {
            const shown = foundDates.map((d) => formatExamDate(d)).join(" and ");
            step({ kind: "memory.decision", label: "CLARIFY — multiple dates found", detail: `target=exam_date · ${existingTxt} · candidates=${foundDates.join(", ")}`, ok: true });
            reply.text = `I found more than one date there — ${shown}. Which one is your exam date? I won't guess between them${current ? `; right now I have ${current.display}` : ""}.`;
            break;
          }
          if (!intent.date) {
            const relative = /\b(?:next|this|coming)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)\b|\btomorrow\b|\bin\s+\d+\s+(?:day|days|week|weeks|month|months)\b|\bend of (?:the )?(?:week|month)\b|\bsoon\b|\blater\b/i.test(intent.raw);
            step({ kind: "memory.decision", label: "CLARIFY — no exact calendar date", detail: `target=exam_date · ${existingTxt} · raw="${intent.raw}"`, ok: true });
            reply.text = relative
              ? `I don't want to guess a relative date like "${intent.raw}". Give me the calendar date — e.g. "5 March 2027" — and I'll remember exactly that.`
              : `I couldn't read an exact date in "${intent.raw}". Try one like "20 Jan 2027", "January 20, 2027" or "2027-01-20" — I'll store exactly what you confirm.`;
            break;
          }
          const res = await upsertFact(userId, "exam_date", intent.date, { sessionId });
          const fact = res.fact;
          const days = daysUntil(intent.date);
          const timeNote = days >= 0 ? `That's ${days} day${days === 1 ? "" : "s"} from today.` : "Heads up: that date is already in the past — double-check it.";
          const action = res.status === "created" ? "CREATE" : res.status === "updated" ? "UPDATE" : "NOOP";
          step({ kind: "memory.decision", label: `${action} exam_date`, detail: `incoming="${intent.raw}" → ${fact.display} · ${existingTxt} · explicit statement, date validated`, ok: true });
          if (res.status === "created") reply.text = `Got it — I'll remember your exam is on ${fact.display}. ${timeNote}`;
          else if (res.status === "updated") reply.text = `Updated. Your exam date moved from ${res.previous!.display} to ${fact.display}. ${timeNote}`;
          else reply.text = `Your exam is already stored as ${fact.display}. ${timeNote}`;
          reply.citations = [citationOf(fact)];
          reply.memoryChanged = res.status !== "unchanged";
          step({ kind: "memory.write", label: `Omega Memory ${res.status}`, detail: `exam_date = ${intent.date} · rev ${fact.revision} (${fact.id})`, ok: true });
          break;
        }

        case "recall_exam": {
          const exam = byKey("exam_date");
          if (exam) {
            const days = daysUntil(exam.value);
            reply.text = `Your exam is on ${exam.display}${days >= 0 ? ` — ${days} day${days === 1 ? "" : "s"} from today` : " (that date is in the past)"}.`;
            reply.citations = [citationOf(exam)];
            step({ kind: "memory.cite", label: "answer grounded in memory", detail: `exam_date ← ${exam.id}`, ok: true });
          } else {
            reply.text = "I don't have an exam date stored for you, and I won't guess. Tell me something like \"My exam is on 20 January 2027\" and I'll remember it.";
          }
          break;
        }

        case "recall_all": {
          doPolish = false; // keep the exact, complete ledger — rephrasing may drop a stored fact
          if (!facts.length) {
            reply.text = "I don't have anything stored about you yet. Tell me your exam date or weakest area and I'll remember it.";
          } else {
            reply.text = `Here's everything I have stored about you:\n${facts.map((f) => `• ${f.label}: ${f.display}`).join("\n")}\nIf it isn't listed here, I don't know it.`;
            reply.citations = citationsFrom(facts);
          }
          break;
        }

        case "recall_fact": {
          const f = byKey(intent.key);
          if (f) {
            reply.text = `${f.label}: ${f.display}.`;
            reply.citations = [citationOf(f)];
          } else {
            reply.text = `I don't have your ${intent.key.replace("_", " ")} stored, and I won't guess. Tell me and I'll remember it.`;
          }
          break;
        }

        case "set_weak": {
          const resolved = resolveArea(intent.area);
          if (!resolved) {
            reply.text = `I couldn't map "${intent.area}" to a Security+ area yet. Try one of: general security concepts, threats & vulnerabilities, security architecture, security operations, or program & risk.`;
            break;
          }
          const existingWeak = byKey("weak_area");
          const existingStrong = byKey("strong_area");
          if (existingStrong && existingStrong.area?.domain === resolved.domain && (existingStrong.area?.topic ?? "") === (resolved.topic ?? "")) {
            await forgetFacts(userId, [existingStrong], "moved from strong to weak");
            step({ kind: "memory.forget", label: "removed conflicting strong area", detail: existingStrong.id, ok: true });
          }
          const weakAction = existingWeak ? (existingWeak.value === resolved.label ? "NOOP" : "UPDATE") : "CREATE";
          step({ kind: "memory.decision", label: `${weakAction} weak_area`, detail: `incoming="${intent.area}" → ${resolved.label} (${resolved.domain}${resolved.topic ? "/" + resolved.topic : ""}) · existing=${existingWeak?.display ?? "none"}`, ok: true });
          const res = await upsertFact(userId, "weak_area", resolved.label, { sessionId, area: { domain: resolved.domain, topic: resolved.topic } });
          const fact = res.fact;
          reply.text = res.status === "updated"
            ? `Updated. I'll remember ${res.previous!.display} → ${fact.display} as your weakest area, and bias quizzes toward it.`
            : res.status === "created"
              ? `Noted — I'll remember ${fact.display} is your weakest area and bias your quizzes toward it.`
              : `${fact.display} is already stored as your weakest area.`;
          reply.citations = [citationOf(fact)];
          reply.memoryChanged = res.status !== "unchanged";
          step({ kind: "memory.write", label: `Omega Memory ${res.status}`, detail: `weak_area = ${fact.value} → ${resolved.domain}${resolved.topic ? "/" + resolved.topic : ""}`, ok: true });
          break;
        }

        case "set_strong": {
          const resolved = resolveArea(intent.area);
          if (!resolved) {
            reply.text = `I couldn't map "${intent.area}" to a Security+ area yet. Try naming a domain or topic, like "cryptography" or "security operations".`;
            break;
          }
          const existingWeak = byKey("weak_area");
          const existingStrong = byKey("strong_area");
          const weakMatches = existingWeak && existingWeak.area?.domain === resolved.domain && (existingWeak.area?.topic ?? "") === (resolved.topic ?? "");
          let weakNote = "";
          if (weakMatches) {
            await forgetFacts(userId, [existingWeak], "learner now reports it as a strong area");
            weakNote = ` I also removed ${existingWeak.display} from your weak areas.`;
            step({ kind: "memory.forget", label: "resolved weak area removed", detail: `${existingWeak.id}`, ok: true });
          }
          const strongAction = existingStrong ? (existingStrong.value === resolved.label ? "NOOP" : "UPDATE") : "CREATE";
          step({ kind: "memory.decision", label: `${strongAction} strong_area${weakMatches ? " + DELETE weak_area" : ""}`, detail: `incoming="${intent.area}" → ${resolved.label} · existing strong=${existingStrong?.display ?? "none"}${weakMatches ? ` · resolved conflict with weak=${existingWeak!.display}` : ""}`, ok: true });
          const res = await upsertFact(userId, "strong_area", resolved.label, { sessionId, area: { domain: resolved.domain, topic: resolved.topic } });
          const fact = res.fact;
          reply.text = (res.status === "updated"
            ? `Updated — your strongest area is now ${fact.display}.`
            : `Noted — I'll remember ${fact.display} as a strong area.`) + weakNote;
          reply.citations = [citationOf(fact)];
          reply.memoryChanged = true;
          step({ kind: "memory.write", label: `Omega Memory ${res.status}`, detail: `strong_area = ${fact.value}`, ok: true });
          break;
        }

        case "remove_weak": {
          const resolved = resolveArea(intent.area);
          const weak = byKey("weak_area");
          const matches = weak && resolved && weak.area?.domain === resolved.domain && (weak.area?.topic ?? "") === (resolved.topic ?? "");
          if (weak && matches) {
            await forgetFacts(userId, [weak], "learner says no longer weak");
            reply.text = `Good news — I've removed ${weak.display} from your weak areas and verified the deletion. Say "I'm strong at ${weak.value}" if you want it recorded as a strength.`;
            reply.memoryChanged = true;
            step({ kind: "memory.forget", label: "weak area removed", detail: weak.id, ok: true });
          } else {
            reply.text = `I don't have ${resolved?.label ?? intent.area} stored as your weak area, so there's nothing to remove.`;
          }
          break;
        }

        case "set_style": {
          const cur = byKey("explanation_style");
          const styleHuman: Record<string, string> = {
            concise: "short and concise",
            detailed: "detailed",
            examples: "example-led",
            "quiz-first": "quiz-first (questions before explanations)",
          };
          step({ kind: "memory.decision", label: `${cur ? (cur.value === intent.style ? "NOOP" : "UPDATE") : "CREATE"} explanation_style`, detail: `incoming style=${intent.style} · existing=${cur?.display ?? "none"}`, ok: true });
          const res = await upsertFact(userId, "explanation_style", intent.style, { sessionId });
          reply.text = res.status === "unchanged"
            ? `Your explanation style is already ${styleHuman[intent.style] ?? intent.style}.`
            : `Got it — I'll keep explanations ${styleHuman[intent.style] ?? intent.style}.`;
          reply.citations = [citationOf(res.fact)];
          reply.memoryChanged = res.status !== "unchanged";
          break;
        }

        case "set_minutes": {
          const mins = intent.minutes;
          if (mins < 5 || mins > 240) {
            reply.text = `I'll store a daily study budget between 5 and 240 minutes — ${mins} isn't realistic as a daily figure.`;
            break;
          }
          const res = await upsertFact(userId, "daily_minutes", String(mins), { sessionId });
          reply.text = res.status === "updated"
            ? `Updated — your daily study budget is now ${mins} minutes (was ${res.previous!.display}).`
            : `Noted — I'll plan around ${mins} minutes of study a day.`;
          reply.citations = [citationOf(res.fact)];
          reply.memoryChanged = res.status !== "unchanged";
          break;
        }

        case "set_name": {
          const existing = byKey("name");
          // Identity guard: a casual "Hi, I'm Chidi" must not silently rename Ada's profile and leak Ada's memories to Chidi.
          if (intent.soft && existing && existing.value.toLowerCase() !== intent.name.toLowerCase()) {
            step({ kind: "memory.decision", label: "CLARIFY — different learner name on this profile", detail: `existing name=${existing.value} · incoming=${intent.name} · no write (identity isolation)`, ok: true });
            reply.text = `This learner profile is saved for ${existing.value}, so I won't quietly mix it with someone else's memories. Click "New learner" (top-left) to start a fresh profile for ${intent.name}, or say "call me ${intent.name}" if you're ${existing.value} and want to rename this profile.`;
            break;
          }
          const action = existing ? (existing.value === intent.name ? "NOOP" : "UPDATE") : "CREATE";
          const res = await upsertFact(userId, "name", intent.name, { sessionId });
          step({ kind: "memory.decision", label: `${action} name`, detail: `incoming=${intent.name} · ${existing ? `existing=${existing.value}` : "no existing name"}`, ok: true });
          reply.text = res.status === "updated" ? `Updated — I'll call you ${intent.name} from now on.` : `Nice to meet you, ${intent.name} — I'll remember that.`;
          reply.citations = [citationOf(res.fact)];
          reply.memoryChanged = res.status !== "unchanged";
          break;
        }

        case "forget": {
          doPolish = false;
          const targets = await resolveForgetTargets(userId, intent.target);
          step({ kind: "memory.decision", label: targets.length ? `DELETE ${targets.length} record${targets.length === 1 ? "" : "s"}` : "NOOP — nothing matched", detail: `request="${intent.target}" · matches=[${targets.map((f) => f.key).join(", ")}] · untouched=[${facts.filter((f) => !targets.some((t) => t.id === f.id)).map((f) => f.key).join(", ")}]`, ok: true });
          if (!targets.length) {
            reply.text = "I don't have anything stored for that, so there's nothing to erase.";
            break;
          }
          const isAll = ["all", "everything"].includes(intent.target.toLowerCase());
          const res = await forgetFacts(userId, targets, isAll ? "learner asked to forget everything" : "learner asked to forget");
          const verified = res.receipts.filter((r) => r.deleted).length;
          const labels = res.removed.map((f) => `${f.label} (${f.display})`).join(", ");
          if (isAll) {
            reply.text = `Done. I erased all ${res.removed.length} thing${res.removed.length === 1 ? "" : "s"} I had stored about you: ${labels}. Omega Memory returned ${verified} verified deletion receipt${verified === 1 ? "" : "s"}. A new session won't recall any of it — and I won't guess it back.`;
          } else {
            const r = res.receipts[0];
            reply.text = `Forgotten: ${labels}. I deleted ${res.removed.length} record${res.removed.length === 1 ? "" : "s"} through Omega Memory's verifiable delete${r ? ` (receipt ${shortId(r.recordId)}…, sha256 ${r.contentSha256.slice(0, 12)}…)` : ""}. It's gone from any new session.`;
          }
          reply.receipts = res.receipts;
          reply.memoryChanged = true;
          step({ kind: "memory.forget", label: "Omega Memory verifiable delete", detail: `${res.removed.length} record(s) erased · ${verified} receipt(s)`, ok: true });
          break;
        }

        case "progress": {
          doPolish = false; // scores must be shown exactly as computed from recorded attempts
          const storedWeak = byKey("weak_area");
          const storedExam = byKey("exam_date");
          if (summary.totalAttempts === 0) {
            const bits: string[] = [];
            if (storedExam) bits.push(`your exam is on ${storedExam.display}`);
            if (storedWeak) bits.push(`you told me ${storedWeak.display} is your weakest area`);
            reply.text = `I haven't quizzed you yet, so I don't have any scores for you — I won't make one up.${bits.length ? ` What I do know: ${bits.join("; ")}.` : ""} Want me to start a quiz?`;
            reply.citations = citationsFrom([storedExam, storedWeak].filter(Boolean) as Fact[]);
            step({ kind: "plan", label: "scores withheld", detail: "0 recorded attempts — no score fabricated", ok: true });
          } else {
            const breakdown = summary.assessed.map((d) => `${d.short}: ${d.correct}/${d.attempted} (${d.pct}%)`).join("; ");
            const weakLine = summary.weakest && (summary.weakest.pct ?? 0) < 100
              ? ` Weakest so far: ${summary.weakest.name} at ${summary.weakest.pct}%.`
              : " No weak spot in your quiz record yet.";
            const storedLine = storedWeak && summary.weakest && !storedWeak.display.toLowerCase().includes(summary.weakest.short.toLowerCase())
              ? ` You also told me ${storedWeak.display} is your weakest area.` : "";
            reply.text = `You've answered ${summary.totalCorrect}/${summary.totalAttempts} quiz questions correctly (${summary.overallPct}%). ${breakdown}.${weakLine}${storedLine} Want a quiz on ${storedWeak?.display ?? (summary.weakest && (summary.weakest.pct ?? 0) < 100 ? summary.weakest.name : summary.unassessed[0]?.name ?? "your weakest area")}?`;
            reply.citations = citationsFrom([storedWeak].filter(Boolean) as Fact[]);
            step({ kind: "plan", label: "mastery computed", detail: `${summary.totalAttempts} attempts → overall ${summary.overallPct}%`, ok: true });
          }
          break;
        }

        case "plan": {
          const storedExam = byKey("exam_date");
          const storedWeak = byKey("weak_area");
          const storedMinutes = byKey("daily_minutes");
          let focusDomain: DomainId | null = storedWeak?.area?.domain ?? null;
          let focusLabel: string | null = storedWeak?.display ?? null;
          let why = "you told me this is your weakest area";
          if (!focusDomain && summary.weakest && (summary.weakest.pct ?? 0) < 100) {
            focusDomain = summary.weakest.id;
            focusLabel = summary.weakest.name;
            why = `it's your lowest quiz score so far (${summary.weakest.pct}%)`;
          }
          if (!focusDomain && summary.unassessed.length) {
            focusDomain = summary.unassessed[0].id;
            focusLabel = summary.unassessed[0].name;
            why = "you have no quiz evidence there yet";
          }
          const examLine = storedExam
            ? (daysUntil(storedExam.value) >= 0 ? `You have ${daysUntil(storedExam.value)} days until your exam on ${storedExam.display}.` : `Your stored exam date (${storedExam.display}) is in the past — want to update it?`)
            : "I don't have your exam date stored yet, so I can't pace the plan.";
          const budgetLine = storedMinutes ? ` With ${storedMinutes.value} minutes a day, ` : " ";
          if (!focusDomain) {
            reply.text = `${examLine} I don't have enough stored to pick a focus yet — tell me your weakest area or say "quiz me" so I have evidence.`;
          } else {
            const d = DOMAIN_BY_ID[focusDomain];
            reply.text = `${examLine}${budgetLine}start with ${focusLabel} (${d.name}) — ${why}. Say "quiz me" and I'll ask a question from there.`;
          }
          reply.citations = citationsFrom([storedExam, storedWeak, storedMinutes].filter(Boolean) as Fact[]);
          step({ kind: "plan", label: "study plan", detail: `focus=${focusLabel ?? "none"} · ${why}`, ok: true });
          break;
        }

        case "start_quiz": {
          doPolish = false;
          let domain: DomainId | undefined;
          let topic: string | undefined;
          let reason = "";
          let usedFact: Fact | undefined;
          const storedWeak = byKey("weak_area");
          const explicit = intent.areaText ? resolveArea(intent.areaText) : null;
          if (explicit) {
            domain = explicit.domain;
            topic = explicit.topic;
            reason = "you asked for it";
          } else if (storedWeak?.area) {
            domain = storedWeak.area.domain;
            topic = storedWeak.area.topic;
            reason = "your stored weakest area";
            usedFact = storedWeak;
          } else if (summary.weakest && (summary.weakest.pct ?? 0) < 100) {
            domain = summary.weakest.id;
            reason = `your lowest score so far (${summary.weakest.pct}%)`;
          } else if (summary.unassessed.length) {
            domain = summary.unassessed[0].id;
            reason = "the domain with no quiz evidence yet";
          }
          const q = pickQuestion(userId, { domain, topic });
          session.activeQuiz = { questionId: q.id, askedAt: new Date().toISOString() };
          const payload = quizPayload(q, reason);
          reply.quiz = payload;
          reply.text = `Quiz time — ${payload.domainName}${topic ? ` · ${topic.replace(/-/g, " ")}` : ""} (picked because ${reason}). Pick A, B, C or D.`;
          reply.citations = usedFact ? [citationOf(usedFact)] : [];
          step({ kind: "quiz.pick", label: "question selected", detail: `${q.id} · ${payload.domainName}${topic ? "/" + topic : ""} · ${reason}`, ok: true });
          break;
        }

        case "stop_quiz": {
          doPolish = false;
          session.activeQuiz = undefined;
          reply.text = "Quiz stopped — no answer recorded. Say \"quiz me\" whenever you want another question.";
          step({ kind: "quiz.stop", label: "active quiz cleared", ok: true });
          break;
        }

        case "answer_quiz": {
          scoreActiveQuiz(intent.choice);
          break;
        }

        case "explain": {
          doPolish = false; // verified note wording (or refusal) is shipped verbatim
          const q = findExplainQuestion(intent.topic);
          if (q) {
            reply.text = `${q.explanation} Reference: ${q.reference}.`;
            step({ kind: "notes.lookup", label: "verified notes matched", detail: `${q.id} · ${q.topic}`, ok: true });
          } else {
            reply.text =
              "That topic isn't in my verified notes, and I'd rather not guess. " +
              "I can explain: cryptography, PKI, zero trust, phishing, malware and ransomware, SQL injection, XSS, least privilege, network segmentation, DMZ, MFA, cloud shared responsibility, honeypots, incident response, SIEM, DLP, NAC, backups, vulnerability management, risk transfer, BCP/DRP, third-party risk, HIPAA/PCI DSS/GDPR, security awareness, and data classification.";
            step({ kind: "notes.lookup", label: "no verified note", detail: "refused to answer ungrounded topic", ok: true });
          }
          break;
        }

        case "general":
        default: {
          if (session.activeQuiz) {
            const q = questionById(session.activeQuiz.questionId);
            const choice = q ? matchOptionText(q, message) : null;
            if (q && choice !== null) {
              scoreActiveQuiz(choice);
              break;
            }
          }
          reply.text = "I don't have anything stored or verified that answers that, and I won't guess. I can help with your exam date, weak areas, quiz progress, or explain Security+ topics from my verified notes — say \"help\" to see examples.";
          step({ kind: "notes.lookup", label: "no grounded answer", detail: "refused to speculate", ok: true });
          break;
        }
      }
    }
  } catch (e: any) {
    if (e?.code === "DELETION_UNVERIFIED") {
      const removed: Fact[] = e.removed ?? [];
      const failed: Fact[] = e.failed ?? [];
      doPolish = false;
      reply.text = failed.length
        ? `I couldn't verify that ${failed.map((f) => f.label).join(", ")} ${failed.length === 1 ? "was" : "were"} erased, so I won't claim ${failed.length === 1 ? "it is" : "they are"} gone.${removed.length ? ` Verified as removed: ${removed.map((f) => f.label).join(", ")}.` : ""} ${failed.length === 1 ? "It may still be stored — please try again." : "They may still be stored — please try again."}`
        : "I couldn't verify the deletion, so I won't claim it was erased. Please try again.";
      reply.memoryChanged = removed.length > 0;
      step({ kind: "error", label: "deletion not verified", detail: `removed=${removed.length} · unverified=${failed.length}`, ok: false });
    } else {
      reply.text = "Something went wrong on my side, so I'm not going to pretend I answered. Please try that again.";
      step({ kind: "error", label: "turn failed", detail: String(e?.message ?? e).slice(0, 200), ok: false });
    }
  }

  // LLM polish + deterministic verifier (conversational replies only; quiz text stays verbatim)
  if (doPolish && reply.text && !reply.quiz && !reply.quizResult) {
    const factsUsed = reply.citations.map((c) => ({ label: c.label, display: c.display, content: c.content }));
    const polish = await polishGrounded({ draft: reply.text, facts: factsUsed, userMessage: safeMessage });
    reply.llm = polish.llm;
    step({
      kind: "llm.polish",
      label: polish.llm.used ? `LLM rephrased (${polish.llm.model})` : polish.llm.attempted ? `LLM draft skipped (${polish.llm.reason ?? "unavailable"})` : "LLM polish disabled",
      detail: `${polish.llm.ms} ms`,
      ok: true,
      ms: polish.llm.ms,
    });
    step({
      kind: "verify",
      label: polish.llm.used ? "grounding verifier passed" : "shipped original grounded draft",
      detail: polish.llm.used ? "every number/date/month in the rewrite exists in the draft" : (polish.llm.reason ?? "draft used unchanged"),
      ok: true,
    });
    reply.text = polish.text;
  } else {
    reply.llm = { attempted: false, ok: false, used: false, verified: false, model: llmInfo().model, ms: 0, reason: "verbatim reply" };
  }

  trace.ms = Date.now() - t0;
  step({ kind: "response", label: "reply ready", detail: `${reply.text.length} chars · ${reply.citations.length} citation(s) · ${trace.ms} ms`, ok: true });
  session.messages.push({ role: "assistant", content: reply.text, at: new Date().toISOString() });
  saveTrace(userId, trace);
  return reply;
}

// ── state for the UI ─────────────────────────────────────────────────────────
export interface MemoryState {
  userId: string;
  sessionId: string;
  today: string;
  facts: Fact[];
  activity: ActivityEntry[];
  progress: ProgressSummary;
  traces: Trace[];
  activeQuiz: QuizPayload | null;
  welcome: { text: string; citations: Citation[] };
  llm: ReturnType<typeof llmInfo>;
}

function quizPayloadFromActive(questionId: string): QuizPayload | null {
  const q = questionById(questionId);
  if (!q) return null;
  return quizPayload(q, "in progress");
}

export async function getState(userIdRaw: string, sessionIdRaw: string): Promise<MemoryState> {
  const userId = userIdRaw.trim() || "learner";
  const sessionId = sessionIdRaw || "default";
  const session = getSession(userId, sessionId);
  const facts = await listFacts(userId);
  const welcome = await buildWelcome(userId);
  return {
    userId,
    sessionId,
    today: new Date().toISOString().slice(0, 10),
    facts,
    activity: activityFor(userId),
    progress: summaryFor(userId),
    traces: tracesFor(userId).slice(0, 6),
    activeQuiz: session.activeQuiz ? quizPayloadFromActive(session.activeQuiz.questionId) : null,
    welcome,
    llm: llmInfo(),
  };
}

/** Clear all demo data for one learner (used by the "Reset demo" button and eval cleanup). */
export async function resetLearner(userId: string): Promise<void> {
  await forgetEverything(userId, "demo reset");
  clearProgress(userId);
  clearActivity(userId);
  clearTraces(userId);
  for (const key of [...sessions.keys()]) if (key.startsWith(`${userId}:`)) sessions.delete(key);
}

export { screenSecret };

export const SUGGESTIONS = [
  "My exam is on 20 January 2027.",
  "I'm weakest at cryptography.",
  "Quiz me",
  "How am I doing?",
  "What do you know about me?",
  "Forget my exam date.",
];

// keep imported helpers referenced
void getFact; void forgetEverything;
