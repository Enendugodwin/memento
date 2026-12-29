/** Deterministic mastery ledger. Scores are only ever computed from recorded attempts — never guessed. */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./memory.ts";
import { DOMAINS, DOMAIN_BY_ID, QUESTIONS } from "./quizbank.ts";
import type { DomainId, Question } from "./quizbank.ts";

const PROGRESS_FILE = path.join(DATA_DIR, "progress.json");

export interface Attempt {
  questionId: string;
  domain: DomainId;
  topic: string;
  correct: boolean;
  at: string;
}

type ProgressMap = Record<string, Attempt[]>;

function readAll(): ProgressMap {
  try {
    return JSON.parse(fs.readFileSync(PROGRESS_FILE, "utf8"));
  } catch {
    return {};
  }
}

function writeAll(all: ProgressMap): void {
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(all, null, 2));
}

export function attemptsFor(userId: string): Attempt[] {
  return readAll()[userId] ?? [];
}

export function clearProgress(userId: string): void {
  const all = readAll();
  delete all[userId];
  writeAll(all);
}

export function recordAttempt(userId: string, q: Question, correct: boolean, at = new Date().toISOString()): Attempt[] {
  const all = readAll();
  const list = all[userId] ?? [];
  list.push({ questionId: q.id, domain: q.domain, topic: q.topic, correct, at });
  all[userId] = list;
  writeAll(all);
  return list;
}

export interface DomainMastery {
  id: DomainId;
  name: string;
  short: string;
  weight: number;
  attempted: number;
  correct: number;
  pct: number | null;
}

export function masteryFor(userId: string): DomainMastery[] {
  const attempts = attemptsFor(userId);
  return DOMAINS.map((d) => {
    const mine = attempts.filter((a) => a.domain === d.id);
    const correct = mine.filter((a) => a.correct).length;
    return {
      id: d.id,
      name: d.name,
      short: d.short,
      weight: d.weight,
      attempted: mine.length,
      correct,
      pct: mine.length ? Math.round((correct / mine.length) * 100) : null,
    };
  });
}

export interface ProgressSummary {
  totalAttempts: number;
  totalCorrect: number;
  overallPct: number | null;
  domains: DomainMastery[];
  assessed: DomainMastery[];
  weakest: DomainMastery | null;
  strongest: DomainMastery | null;
  unassessed: DomainMastery[];
}

export function summaryFor(userId: string): ProgressSummary {
  const domains = masteryFor(userId);
  const totalAttempts = domains.reduce((n, d) => n + d.attempted, 0);
  const totalCorrect = domains.reduce((n, d) => n + d.correct, 0);
  const assessed = domains.filter((d) => d.attempted > 0).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0));
  return {
    totalAttempts,
    totalCorrect,
    overallPct: totalAttempts ? Math.round((totalCorrect / totalAttempts) * 100) : null,
    domains,
    assessed,
    weakest: assessed[0] ?? null,
    strongest: assessed.length ? assessed[assessed.length - 1] : null,
    unassessed: domains.filter((d) => d.attempted === 0),
  };
}

export function attemptedQuestionIds(userId: string): Set<string> {
  return new Set(attemptsFor(userId).map((a) => a.questionId));
}

export interface PickOptions {
  domain?: DomainId;
  topic?: string;
}

/** Pick the next question, preferring unseen questions and the requested/stored weak area. */
export function pickQuestion(userId: string, opts: PickOptions = {}): Question {
  const seen = attemptedQuestionIds(userId);
  let pool = QUESTIONS.filter((q) => (opts.domain ? q.domain === opts.domain : true));
  if (opts.topic) {
    const topical = pool.filter((q) => q.topic === opts.topic);
    if (topical.length) pool = topical;
  }
  if (!pool.length) pool = QUESTIONS.filter((q) => (opts.domain ? q.domain === opts.domain : true));
  if (!pool.length) pool = QUESTIONS;
  const unseen = pool.filter((q) => !seen.has(q.id));
  const candidates = unseen.length ? unseen : pool;
  return candidates[0];
}

export function domainLabel(id: DomainId): string {
  return DOMAIN_BY_ID[id]?.name ?? id;
}
