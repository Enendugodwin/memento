/**
 * Memento's memory layer — built on Future AGI Omega Memory.
 *
 * One FileMemoryStore holds every learner's facts, isolated by Omega's `user` scope
 * + `ownerId`. Every fact carries provenance (key, label, value, source, learnedAt)
 * in Omega's record metadata, and erasure goes through Omega's verifiable delete so
 * the UI can show a signed deletion receipt instead of asking you to take our word.
 */
import fs from "node:fs";
import path from "node:path";
import { FileMemoryStore, verifiablyDeleteMemory } from "@future-agi/omega-memory";
import { DOMAIN_BY_ID, DOMAINS } from "./quizbank.ts";
import type { DomainId } from "./quizbank.ts";

export const DATA_DIR = process.env.MEMENTO_DATA_DIR ?? path.resolve(process.cwd(), "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const MEMORY_FILE = path.join(DATA_DIR, "memory.json");
const ACTIVITY_FILE = path.join(DATA_DIR, "activity.json");
const TRACE_FILE_PATH = path.join(DATA_DIR, "traces.json");

export const store = new FileMemoryStore(MEMORY_FILE);

export type FactKey = "name" | "exam_date" | "weak_area" | "strong_area" | "explanation_style" | "daily_minutes";

export interface FactArea {
  domain: DomainId;
  topic?: string;
}

export interface Fact {
  id: string;
  key: FactKey;
  value: string;
  display: string;
  label: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  area?: FactArea;
}

export interface Citation {
  id: string;
  key: FactKey;
  label: string;
  display: string;
  content: string;
  learnedAt: string;
}

export interface ActivityEntry {
  id: string;
  at: string;
  op: "remembered" | "updated" | "forgotten" | "blocked";
  key?: string;
  label: string;
  value?: string;
  previous?: string;
  note?: string;
  receipt?: {
    recordId: string;
    deletedAt: string;
    contentSha256: string;
    found: boolean;
    deleted: boolean;
    verified?: boolean;
  };
}

const FACT_LABELS: Record<FactKey, string> = {
  name: "Name",
  exam_date: "Exam date",
  weak_area: "Weakest area",
  strong_area: "Strongest area",
  explanation_style: "Explanation style",
  daily_minutes: "Daily study budget",
};

export function citationOf(f: Fact): Citation {
  return { id: f.id, key: f.key, label: f.label, display: f.display, content: f.content, learnedAt: f.createdAt };
}

// ── activity log (UI ledger of remembers / updates / verifiable erasures) ────
function readActivity(): Record<string, ActivityEntry[]> {
  try {
    return JSON.parse(fs.readFileSync(ACTIVITY_FILE, "utf8"));
  } catch {
    return {};
  }
}

function appendActivity(userId: string, entry: Omit<ActivityEntry, "id" | "at">): ActivityEntry {
  const all = readActivity();
  const full: ActivityEntry = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    ...entry,
  };
  all[userId] = [full, ...(all[userId] ?? [])].slice(0, 60);
  fs.writeFileSync(ACTIVITY_FILE, JSON.stringify(all, null, 2));
  return full;
}

export function activityFor(userId: string): ActivityEntry[] {
  return readActivity()[userId] ?? [];
}

export function clearActivity(userId: string): void {
  const all = readActivity();
  delete all[userId];
  fs.writeFileSync(ACTIVITY_FILE, JSON.stringify(all, null, 2));
}

// ── dates ────────────────────────────────────────────────────────────────────
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function isoFrom(y: number, m: number, d: number): string | null {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (y < 2020 || y > 2040 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** Parse flexible date phrases into YYYY-MM-DD. Returns null if nothing sensible is found. */
export function parseExamDate(raw: string, now = new Date()): string | null {
  const text = raw
    .trim()
    .replace(/[.?!]+$/, "")
    .replace(/\bof\b/gi, " ")
    .replace(/\s+/g, " ");
  if (!text) return null;

  // ISO: 2027-01-20
  let m = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return isoFrom(+m[1], +m[2], +m[3]);

  // 20/01/2027 or 20-01-2027 (day first)
  m = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/);
  if (m) return isoFrom(+m[3], +m[2], +m[1]);

  // 20 January 2027 | 20 Jan
  m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})(?:,?\s+(20\d{2}))?\b/);
  if (m && MONTHS[m[2].toLowerCase()]) {
    const month = MONTHS[m[2].toLowerCase()];
    const year = m[3] ? +m[3] : defaultYear(month, +m[1], now);
    return isoFrom(year, month, +m[1]);
  }

  // January 20, 2027 | Jan 20th
  m = text.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/);
  if (m && MONTHS[m[1].toLowerCase()]) {
    const month = MONTHS[m[1].toLowerCase()];
    const year = m[3] ? +m[3] : defaultYear(month, +m[2], now);
    return isoFrom(year, month, +m[2]);
  }

  // bare 2027-01-20 handled; also "January 2027" is not a day → reject
  const fallback = Date.parse(text);
  if (!Number.isNaN(fallback)) return new Date(fallback).toISOString().slice(0, 10);
  return null;
}

function defaultYear(month: number, day: number, now: Date): number {
  const y = now.getUTCFullYear();
  const candidate = Date.UTC(y, month - 1, day);
  return candidate < Date.UTC(y, now.getUTCMonth(), now.getUTCDate()) ? y + 1 : y;
}

/** Find every distinct date mentioned in a sentence (for "which one?" clarification when a message contains several). */
export function extractDates(raw: string, now = new Date()): string[] {
  const text = raw.replace(/\bof\b/gi, " ").replace(/\s+/g, " ");
  const found = new Set<string>();
  for (const m of text.matchAll(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g)) {
    const iso = isoFrom(+m[1], +m[2], +m[3]);
    if (iso) found.add(iso);
  }
  for (const m of text.matchAll(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/g)) {
    const iso = isoFrom(+m[3], +m[2], +m[1]);
    if (iso) found.add(iso);
  }
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})(?:,?\s+(20\d{2}))?\b/g)) {
    const month = MONTHS[m[2].toLowerCase()];
    if (!month) continue;
    const year = m[3] ? +m[3] : defaultYear(month, +m[1], now);
    const iso = isoFrom(year, month, +m[1]);
    if (iso) found.add(iso);
  }
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/g)) {
    const month = MONTHS[m[1].toLowerCase()];
    if (!month) continue;
    const year = m[3] ? +m[3] : defaultYear(month, +m[2], now);
    const iso = isoFrom(year, month, +m[2]);
    if (iso) found.add(iso);
  }
  return [...found];
}

export function formatExamDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(dt);
}

export function daysUntil(iso: string, now = new Date()): number {
  const [y, m, d] = iso.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - today) / 86_400_000);
}

export function titleCase(s: string): string {
  return s.trim().replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── secret screening (never store credentials) ───────────────────────────────
const SECRET_PATTERNS: { re: RegExp; what: string }[] = [
  { re: /\bsk-(?:ant-)?[A-Za-z0-9_\-]{16,}\b/, what: "an API key" },
  { re: /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/, what: "a payment API key" },
  { re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/, what: "a GitHub token" },
  { re: /\bAKIA[0-9A-Z]{16}\b/, what: "an AWS access key" },
  { re: /\bAIza[0-9A-Za-z_\-]{30,}\b/, what: "a Google API key" },
  { re: /\bxox[baprs]-[A-Za-z0-9\-]{10,}\b/, what: "a Slack token" },
  { re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@]+:[^\s@]+@/i, what: "a database connection string with a password" },
  { re: /\bBearer\s+[A-Za-z0-9._\-]{20,}\b/i, what: "a bearer token" },
  { re: /\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/, what: "a JWT" },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, what: "a private key" },
  { re: /\b(?:my|our|the)\s+(?:password|passcode|\bpin\b|api[ _-]?key|secret|access token)\s*(?:is|=|:)\s*\S+/i, what: "a password or secret" },
  { re: /\b(?:password|passcode|\bpin\b|secret|token|api[ _-]?key)\s*(?:is|=|:)\s*["']?(?=[^\s"']*[\d!@#$%^&*_\-])[^\s"']{6,}/i, what: "a password or secret" },
  { re: /\b(?:\d[ -]?){13,16}\b/, what: "a card number" },
];

export function screenSecret(text: string): string | null {
  for (const p of SECRET_PATTERNS) {
    if (p.re.test(text)) return `That looks like ${p.what}. I won't store credentials or secrets in memory — please keep them in a password manager.`;
  }
  return null;
}

/** Remove any secret-looking substrings before a message is written to session history or traces on disk. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const p of SECRET_PATTERNS) {
    const flags = p.re.flags.includes("g") ? p.re.flags : `${p.re.flags}g`;
    out = out.replace(new RegExp(p.re.source, flags), "[redacted secret]");
  }
  return out;
}

// ── fact formatting ──────────────────────────────────────────────────────────
export function factContent(key: FactKey, value: string, area?: FactArea): string {
  switch (key) {
    case "name":
      return `The learner's name is ${value}.`;
    case "exam_date":
      return `Exam date is ${formatExamDate(value)} (${value}).`;
    case "weak_area":
      return `Weakest study area is ${value}${area ? ` (${DOMAIN_BY_ID[area.domain]?.name})` : ""}.`;
    case "strong_area":
      return `Strongest study area is ${value}${area ? ` (${DOMAIN_BY_ID[area.domain]?.name})` : ""}.`;
    case "explanation_style":
      return `Preferred explanation style is ${value}.`;
    case "daily_minutes":
      return `Daily study budget is ${value} minutes per day.`;
  }
}

const STYLE_DISPLAY: Record<string, string> = { concise: "concise", detailed: "detailed", examples: "examples first", "quiz-first": "quiz-first" };

function displayOf(key: FactKey, value: string): string {
  if (key === "exam_date") return formatExamDate(value);
  if (key === "daily_minutes") return `${value} min/day`;
  if (key === "explanation_style") return STYLE_DISPLAY[value] ?? value;
  return value;
}

function toFact(rec: any): Fact | null {
  const meta = rec.metadata;
  if (!meta || meta.fact !== true || typeof meta.key !== "string") return null;
  return {
    id: rec.id,
    key: meta.key as FactKey,
    value: String(meta.value ?? ""),
    display: String(meta.display ?? displayOf(meta.key, String(meta.value ?? ""))),
    label: String(meta.label ?? FACT_LABELS[meta.key as FactKey] ?? meta.key),
    content: rec.content,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    revision: Number(meta.revision ?? 1) || 1,
    area: meta.area as FactArea | undefined,
  };
}

export async function listFacts(userId: string): Promise<Fact[]> {
  // `identity` is required for tenant-scoped listing — without it Omega treats the call as an admin call across owners.
  const recs: any[] = await store.list("user", { identity: { ownerId: userId } });
  const facts = recs.map(toFact).filter(Boolean) as Fact[];
  // Reconciliation view: if a failed/interrupted update ever left two active records for one key,
  // recall uses the highest revision (then newest) and never exposes competing values.
  const best = new Map<FactKey, Fact>();
  for (const f of facts) {
    const cur = best.get(f.key);
    if (!cur || f.revision > cur.revision || (f.revision === cur.revision && f.updatedAt > cur.updatedAt)) best.set(f.key, f);
  }
  const order: FactKey[] = ["name", "exam_date", "weak_area", "strong_area", "explanation_style", "daily_minutes"];
  return [...best.values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key) || a.createdAt.localeCompare(b.createdAt));
}

export async function getFact(userId: string, key: FactKey): Promise<Fact | undefined> {
  return (await listFacts(userId)).find((f) => f.key === key);
}

export interface RecallHit {
  fact: Fact;
  score: number;
}

/** Semantic-ish recall through Omega Memory's search, plus a guaranteed full-fact map for the coach. */
export async function recall(userId: string, query: string, limit = 6): Promise<RecallHit[]> {
  const results: any[] = await store.search({ text: query, scopes: ["user"], ownerId: userId, limit });
  const hits: RecallHit[] = [];
  for (const r of results) {
    const f = toFact(r.record);
    if (f) hits.push({ fact: f, score: Number(r.score) });
  }
  return hits;
}

export interface UpsertResult {
  status: "created" | "updated" | "unchanged";
  fact: Fact;
  previous?: Fact;
}

/**
 * Transactional-style reconcile for one fact key:
 *   1. validate + compare against the active record
 *   2. write the new revision and verify it is retrievable
 *   3. only then verifiably delete the superseded record and verify the deletion
 *   4. log the whole operation (old value summary + receipt); readers dedupe by revision if a
 *      crash ever left both records on disk, so two competing values are never returned.
 */
export async function upsertFact(
  userId: string,
  key: FactKey,
  value: string,
  opts: { sessionId?: string; area?: FactArea; source?: string } = {},
): Promise<UpsertResult> {
  const label = FACT_LABELS[key];
  const display = displayOf(key, value);
  const content = factContent(key, value, opts.area);
  const existing = await getFact(userId, key);

  if (existing && existing.value === value) {
    return { status: "unchanged", fact: existing };
  }

  const previous = existing;
  const revision = previous ? previous.revision + 1 : 1;

  const rec: any = await store.put({
    scope: "user",
    ownerId: userId,
    kind: key === "explanation_style" || key === "daily_minutes" ? "preference" : "semantic",
    content,
    tags: ["fact", key, ...(opts.area ? [opts.area.domain, ...(opts.area.topic ? [opts.area.topic] : [])] : [])],
    importance: key === "exam_date" || key === "weak_area" ? 0.9 : 0.7,
    metadata: {
      fact: true,
      key,
      value,
      display,
      label,
      revision,
      supersedes: previous?.id ?? null,
      status: "active",
      source: opts.source ?? "chat",
      sessionId: opts.sessionId ?? null,
      learnedAt: new Date().toISOString(),
      ...(opts.area ? { area: { domain: opts.area.domain, ...(opts.area.topic ? { topic: opts.area.topic } : {}) } } : {}),
    } as any,
  });

  const fact = toFact(rec)!;
  // Step 2 — verify the new revision is actually retrievable before touching the old one.
  const readBack: any = await store.get(fact.id);
  if (!readBack || readBack.id !== fact.id) throw new Error("memory write verification failed — previous fact left untouched");

  // Step 3 — supersede: verifiably delete the old record (retry once; readers dedupe by revision anyway).
  let receipt: ActivityEntry["receipt"];
  let note: string | undefined;
  if (previous) {
    let r: any = await verifiablyDeleteMemory(store, previous.id);
    if (!r?.deleted) r = await verifiablyDeleteMemory(store, previous.id);
    receipt = { recordId: r.recordId, deletedAt: r.deletedAt, contentSha256: r.contentSha256, found: r.found, deleted: r.deleted, verified: r.verified };
    if (!r?.deleted) note = `reconciliation pending for superseded record ${previous.id}`;
  }

  appendActivity(userId, {
    op: previous ? "updated" : "remembered",
    key,
    label,
    value: display,
    previous: previous?.display,
    receipt,
    ...(note ? { note } : {}),
  });
  return { status: previous ? "updated" : "created", fact, previous };
}

export interface ForgetResult {
  removed: Fact[];
  receipts: NonNullable<ActivityEntry["receipt"]>[];
}

/** Select facts a forget request refers to (supports selective forget: date vs preferences vs everything). */
export async function resolveForgetTargets(userId: string, target: string): Promise<Fact[]> {
  const facts = await listFacts(userId);
  const t = target.trim().toLowerCase();
  if (!t || t === "all" || t === "everything" || t === "anything" || t === "all about me" || t === "all memories") return facts;

  // "forget the first thing" → the earliest stored record
  if (/^first(?:\s+(?:thing|fact|memory|item))?$/.test(t)) {
    return [...facts].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, 1);
  }
  // preferences category (explanation style + daily budget)
  if (/prefer|learning style|study style|study preferences|learning preferences/.test(t) && !/date|exam|test/.test(t)) {
    return facts.filter((f) => f.key === "explanation_style" || f.key === "daily_minutes");
  }

  const keyMap: Record<string, FactKey | FactKey[]> = {
    exam: "exam_date", "exam date": "exam_date", "exam information": "exam_date", "exam info": "exam_date",
    test: "exam_date", "test date": "exam_date", date: "exam_date",
    weak: "weak_area", weakest: "weak_area", "weak area": "weak_area", "weakest area": "weak_area",
    strong: "strong_area", strongest: "strong_area", "strong area": "strong_area", "strongest area": "strong_area",
    style: "explanation_style", "explanation style": "explanation_style", preferences: ["explanation_style", "daily_minutes"],
    "study preferences": ["explanation_style", "daily_minutes"],
    name: "name", minutes: "daily_minutes", budget: "daily_minutes", "study time": "daily_minutes", "study budget": "daily_minutes",
  };
  const direct = keyMap[t];
  if (direct) {
    const keys = Array.isArray(direct) ? direct : [direct];
    return facts.filter((f) => keys.includes(f.key));
  }
  // key mentioned inside a longer phrase (e.g. "the date I told you")
  const matchedByKey = facts.filter((f) => t.includes(f.key.replace("_", " ")) || t.includes(f.label.toLowerCase()) || t.includes(f.label.toLowerCase().replace(" area", "")));
  if (matchedByKey.length) return matchedByKey;

  // token overlap against content/label/key (singularised so "preferences" ≈ "preference")
  const stop = new Set(["my", "the", "a", "an", "about", "of", "that", "this", "please", "memory", "memories", "data", "me", "i", "what", "you", "know", "stored", "remember", "remembered", "forget", "erase", "delete", "remove", "keep", "told", "have", "anything", "everything"]);
  const norm = (s: string) => s.toLowerCase().replace(/s\b/g, "");
  const tokens = t.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !stop.has(w)).map(norm);
  if (!tokens.length) return [];
  return facts.filter((f) => {
    const hay = norm(`${f.key.replace(/_/g, " ")} ${f.label} ${f.value} ${f.display}`);
    return tokens.some((w) => hay.includes(w));
  });
}

/** Raised when Omega Memory does not confirm a deletion; the coach must never claim the record is gone. */
export class DeletionVerificationError extends Error {
  code = "DELETION_UNVERIFIED";
  removed: Fact[];
  failed: Fact[];
  constructor(removed: Fact[], failed: Fact[]) {
    super(`Deletion could not be verified for: ${failed.map((f) => f.label).join(", ") || "unknown"}`);
    this.removed = removed;
    this.failed = failed;
  }
}

/**
 * Remove any persisted values of forgotten facts from the learner's activity ledger and trace history.
 * - activity: remembered/updated entries for those keys lose `value` and `previous` (metadata/audit skeleton stays)
 * - traces: any trace whose content mentions one of the forgotten keys/values is dropped
 * The forget turn itself is saved afterwards and contains only categories + receipt metadata, never the value.
 */
export function purgeForgottenArtifacts(userId: string, removed: Fact[]): void {
  if (!removed.length) return;
  const keys = new Set(removed.map((f) => f.key));
  const needles = new Set<string>();
  for (const f of removed) {
    for (const s of [f.key, f.key.replace(/_/g, " "), f.value, f.display, f.content]) {
      const n = s.trim().toLowerCase();
      if (n.length >= 3) needles.add(n);
    }
  }
  // activity ledger
  const allAct = readActivity();
  const entries = allAct[userId];
  if (entries?.length) {
    for (const e of entries) {
      if (e.op === "remembered" || e.op === "updated") {
        if (e.key && keys.has(e.key as FactKey)) {
          delete e.value;
          delete e.previous;
          e.note = "value purged when learner forgot this fact";
        }
      }
    }
    fs.writeFileSync(ACTIVITY_FILE, JSON.stringify(allAct, null, 2));
  }
  // trace history
  const allTr = readTracesFile();
  const traces = allTr[userId];
  if (traces?.length) {
    const kept = traces.filter((t) => {
      const hay = JSON.stringify(t).toLowerCase();
      for (const n of needles) if (hay.includes(n)) return false;
      return true;
    });
    allTr[userId] = kept;
    fs.writeFileSync(TRACE_FILE_PATH, JSON.stringify(allTr, null, 2));
  }
}

function readTracesFile(): Record<string, any[]> {
  try {
    return JSON.parse(fs.readFileSync(TRACE_FILE_PATH, "utf8"));
  } catch {
    return {};
  }
}

/**
 * Verifiable erase. Every deleted record must come back with `deleted === true` and `verified === true`;
 * if any record cannot be verified, the successful ones are logged and DeletionVerificationError is thrown so
 * the coach reports partial failure instead of claiming success.
 */
export async function forgetFacts(userId: string, facts: Fact[], note?: string): Promise<ForgetResult> {
  const removed: Fact[] = [];
  const failed: Fact[] = [];
  const receipts: ForgetResult["receipts"] = [];
  for (const f of facts) {
    let r: any = await verifiablyDeleteMemory(store, f.id);
    if (!(r?.deleted === true && r?.verified === true)) r = await verifiablyDeleteMemory(store, f.id);
    const ok = r?.deleted === true && r?.verified === true;
    if (ok) {
      removed.push(f);
      receipts.push({ recordId: r.recordId, deletedAt: r.deletedAt, contentSha256: r.contentSha256, found: r.found, deleted: r.deleted, verified: r.verified });
    } else {
      failed.push(f);
    }
  }
  if (removed.length) {
    purgeForgottenArtifacts(userId, removed);
    // For deletion entries we keep only category + receipt metadata — never the deleted value.
    appendActivity(userId, {
      op: "forgotten",
      key: removed.length === 1 ? removed[0].key : undefined,
      label: removed.length === 1 ? removed[0].label : `${removed.length} memories`,
      note: `${note ?? "learner asked to forget"}${failed.length ? ` · ${failed.length} record(s) could not be verified` : ""}`,
      receipt: receipts[0],
    });
  }
  if (failed.length) throw new DeletionVerificationError(removed, failed);
  return { removed, receipts };
}

export async function forgetEverything(userId: string, note = "learner asked to forget everything"): Promise<ForgetResult> {
  const facts = await listFacts(userId);
  return forgetFacts(userId, facts, note);
}

export function logBlocked(userId: string, label: string, note: string): void {
  appendActivity(userId, { op: "blocked", label, note });
}

export const FACT_KEY_LABELS = FACT_LABELS;
export const ALL_DOMAINS = DOMAINS;
