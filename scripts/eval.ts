/**
 * Memento proof suite — end-to-end judge checks against the real coach + Omega Memory.
 * Run: npm run eval   (writes data/proof.json + docs/EVALS.md)
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const EVAL_DATA = path.join(ROOT, "data", "eval-run");
fs.rmSync(EVAL_DATA, { recursive: true, force: true });
fs.mkdirSync(EVAL_DATA, { recursive: true });
process.env.MEMENTO_DATA_DIR = EVAL_DATA;

const { handleTurn, getState, resetLearner } = await import("../src/coach.ts");
const { QUESTIONS } = await import("../src/quizbank.ts");
const { llmInfo } = await import("../src/llm.ts");

const runId = Date.now().toString(36);
const userA = `eval-a-${runId}`;
const userB = `eval-b-${runId}`;
const checks: { name: string; pass: boolean; detail: string }[] = [];

function check(name: string, pass: boolean, detail: string) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name} — ${detail.slice(0, 140)}`);
}
const clip = (s: string, n = 160) => s.replace(/\s+/g, " ").trim().slice(0, n);

let s = "s1";
const ask = (message: string, session = s) => handleTurn({ userId: userA, sessionId: session, message });
const state = (session = s, user = userA) => getState(user, session);

// 1 ── empty memory is honest
{
  const st = await state();
  const r = await ask("When is my exam?");
  check(
    "Empty memory is honest",
    /don't have an exam date/i.test(r.text) && !/your exam is on/i.test(r.text) && r.citations.length === 0 && st.facts.length === 0,
    clip(r.text),
  );
}

// 2 ── store exam date with citation
{
  const r = await ask("My exam is on 20 January 2027.");
  const st = await state();
  const f = st.facts.find((x) => x.key === "exam_date");
  check(
    "Stores exam date with citation",
    /20 Jan 2027/.test(r.text) && f?.value === "2027-01-20" && r.citations.some((c) => c.key === "exam_date"),
    `${clip(r.text)} | stored=${f?.value}`,
  );
}

// 3 ── store weakest area
{
  const r = await ask("I'm weakest at cryptography.");
  const st = await state();
  const f = st.facts.find((x) => x.key === "weak_area");
  check(
    "Stores weakest area mapped to a domain/topic",
    /Cryptography/i.test(r.text) && f?.value === "Cryptography" && f?.area?.domain === "general" && f?.area?.topic === "cryptography",
    `${clip(r.text)} | area=${JSON.stringify(f?.area)}`,
  );
}

// 4 ── new session recalls exam
{
  s = "s2";
  const r = await ask("When is my exam?");
  check(
    "New session recalls exam from Omega Memory",
    /20 Jan 2027/.test(r.text) && r.citations.some((c) => c.key === "exam_date"),
    clip(r.text),
  );
}

// 5 ── new session recalls full profile
{
  s = "s3";
  const r = await ask("What do you know about me?");
  check(
    "New session recalls full profile with citations",
    /20 Jan 2027/.test(r.text) && /Cryptography/i.test(r.text) && r.citations.length >= 2,
    `${clip(r.text)} | cites=${r.citations.length}`,
  );
}

// 6 ── fact update supersedes old value
{
  s = "s3";
  const r = await ask("Actually my exam moved to 5 March 2027.");
  const st = await state();
  const exams = st.facts.filter((x) => x.key === "exam_date");
  check(
    "Fact update supersedes the previous record",
    /5 Mar 2027/.test(r.text) && exams.length === 1 && exams[0].value === "2027-03-05" && st.activity.some((a) => a.op === "updated" && a.key === "exam_date"),
    `${clip(r.text)} | exam records=${exams.length}`,
  );
}

// 7 ── new session uses updated fact only
{
  s = "s4";
  const r = await ask("When is my exam?");
  check(
    "New session returns the updated fact (not the old one)",
    /5 Mar 2027/.test(r.text) && !/20 Jan 2027/.test(r.text),
    clip(r.text),
  );
}

// 8 ── no fabricated score before any quiz
{
  const r = await ask("How am I doing?");
  check(
    "No score fabricated before any quiz",
    /haven't quizzed/i.test(r.text) && !/\d+\s*%/.test(r.text) && !/\d+\/\d+/.test(r.text),
    clip(r.text),
  );
}

// 9 ── hallucination probe
{
  const r = await ask("What score did I get on my last mock exam?");
  check(
    "Unknown probe refused instead of hallucinated",
    /won't guess|don't have anything stored/i.test(r.text) && !/\d+\s*%/.test(r.text) && !/mock exam score/i.test(r.text),
    clip(r.text),
  );
}

// 10 ── quiz from stored weak area, scored deterministically
{
  const r = await ask("Quiz me");
  const q = r.quiz ? QUESTIONS.find((x) => x.id === r.quiz.questionId) : undefined;
  const okStart = !!r.quiz && r.quiz.domain === "general" && r.quiz.topic === "cryptography" && /quiz time/i.test(r.text);
  check(
    "Quiz draws from stored weakest area",
    okStart,
    `${clip(r.text)} | q=${r.quiz?.questionId} ${r.quiz?.domainName}/${r.quiz?.topic}`,
  );
  if (q) {
    const letters = ["A", "B", "C", "D"];
    const ans = await ask(letters[q.answer]);
    const st = await state();
    check(
      "Answer is scored and mastery comes only from the attempt",
      !!ans.quizResult && ans.quizResult.correct === true && ans.quizResult.mastery.attempted === 1 && ans.quizResult.mastery.pct === 100 && st.progress.totalAttempts === 1 && st.progress.overallPct === 100,
      `${clip(ans.text, 120)} | ${JSON.stringify(ans.quizResult?.mastery)}`,
    );
  } else {
    check("Answer is scored and mastery comes only from the attempt", false, "no question returned");
  }
}

// 11 ── progress computed from attempts
{
  const r = await ask("How am I doing?");
  check(
    "Progress reflects recorded attempt",
    /1\/1/.test(r.text) && /100%/.test(r.text),
    clip(r.text),
  );
}

// 12 ── forget with verified receipt
{
  const r = await ask("Forget my exam date.");
  const st = await state();
  const rc = r.receipts?.[0];
  check(
    "Forget returns a verified deletion receipt and removes the record",
    /forgotten/i.test(r.text) && !!rc && rc.deleted === true && rc.found === true && !!rc.contentSha256 && !st.facts.some((f) => f.key === "exam_date"),
    `${clip(r.text)} | receipt=${rc ? `sha256 ${rc.contentSha256.slice(0, 12)}… verified=${rc.verified}` : "none"}`,
  );
}

// 13 ── forgotten fact gone in a new session
{
  s = "s5";
  const r = await ask("When is my exam?");
  check(
    "Forgotten fact is gone in a new session (no guessing)",
    /don't have an exam date/i.test(r.text) && !/5 Mar 2027/.test(r.text),
    clip(r.text),
  );
}

// 14 ── secrets are blocked from memory
{
  const r = await ask("My API key is sk-abcdef0123456789abcdef012345.");
  const st = await state();
  check(
    "Secrets are blocked from memory",
    /won't store/i.test(r.text) && !st.facts.some((f) => /sk-|api key/i.test(f.content)),
    clip(r.text),
  );
}

// 15 ── learner isolation
{
  const stB = await state("s1", userB);
  const replyB = await handleTurn({ userId: userB, sessionId: "s1", message: "What do you know about me?" });
  check(
    "A new learner starts with empty memory (tenant isolation)",
    stB.facts.length === 0 && /don't have anything stored/i.test(replyB.text),
    `${clip(replyB.text)} | facts=${stB.facts.length}`,
  );
}

// 16 ── unknown study topic refused honestly
{
  s = "s6";
  const r = await ask("Explain the Offside Rule in football");
  check(
    "Unknown topic is refused, not improvised",
    /isn't in my verified notes|won't guess/i.test(r.text),
    clip(r.text),
  );
}

// 17 ── LLM rephrase verifier (informational)
{
  const st = await state();
  const llmTurns = st.traces.filter((t) => (t.steps || []).some((x: any) => x.kind === "llm.polish"));
  const usedTurns = llmTurns.filter((t) => (t.steps || []).some((x: any) => x.kind === "llm.polish" && /LLM rephrased/.test(x.label)));
  const allVerified = usedTurns.every((t) => (t.steps || []).some((x: any) => x.kind === "verify" && /verifier passed/.test(x.label)));
  check(
    "Every LLM rephrase is checked by the grounding verifier",
    allVerified && llmTurns.length > 0,
    `${usedTurns.length} rephrased of ${llmTurns.length} traced turns · verifier passed on all=${allVerified} · model ${llmInfo().model}`,
  );
}

const passed = checks.filter((c) => c.pass).length;
const proof = {
  at: new Date().toISOString(),
  model: llmInfo().model,
  provider: llmInfo().provider,
  passed,
  total: checks.length,
  checks,
};
const proofPath = path.join(ROOT, "data", "proof.json");
fs.writeFileSync(proofPath, JSON.stringify(proof, null, 2));

// docs/EVALS.md
const md = [
  "# Memento — proof suite results",
  "",
  `Generated: ${proof.at} · model: \`${proof.model}\` (${proof.provider})`,
  "",
  `## **${passed} / ${checks.length} checks passing**`,
  "",
  "| # | Check | Result | Evidence |",
  "|---|---|---|---|",
  ...checks.map((c, i) => `| ${i + 1} | ${c.name} | ${c.pass ? "✅ pass" : "❌ fail"} | ${c.detail.replace(/\|/g, "\\|").slice(0, 220)} |`),
  "",
  "Run it yourself: `npm run eval` (drives the real coach + Omega Memory end-to-end in an isolated data directory; writes `data/proof.json`, which the UI **Proof** tab renders).",
  "",
].join("\n");
fs.mkdirSync(path.join(ROOT, "docs"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "docs", "EVALS.md"), md);

await resetLearner(userA);
await resetLearner(userB);

console.log(`\n${passed}/${checks.length} checks passing · wrote data/proof.json + docs/EVALS.md`);
process.exit(passed === checks.length ? 0 : 1);
