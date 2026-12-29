/**
 * Memento proof suite — end-to-end judge checks against the real coach + Omega Memory.
 * Run: npm run eval   (writes data/proof.json + docs/EVALS.md)
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const EVAL_DATA = path.join(ROOT, "data", "eval-run");
fs.rmSync(EVAL_DATA, { recursive: true, force: true });
fs.mkdirSync(EVAL_DATA, { recursive: true });
process.env.MEMENTO_DATA_DIR = EVAL_DATA;

const { handleTurn, getState, resetLearner } = await import("../src/coach.ts");
const { QUESTIONS } = await import("../src/quizbank.ts");
const { llmInfo, verifyGrounded } = await import("../src/llm.ts");
const { listFacts } = await import("../src/memory.ts");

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
    /forgotten/i.test(r.text) && !!rc && rc.deleted === true && rc.found === true && rc.verified === true && !!rc.contentSha256 && !st.facts.some((f) => f.key === "exam_date"),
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

// ── extended lifecycle, paraphrase, identity, ambiguity, secret, verifier & restart checks ──
const userC = `eval-c-${runId}`;
const userD = `eval-d-${runId}`;
const askAs = (user: string, message: string, session = "s1") => handleTurn({ userId: user, sessionId: session, message });
const stateAs = (user: string, session = "s1") => getState(user, session);

// 18 ── self-introduction
{
  const r = await askAs(userC, "Hi, I'm Ada.");
  const st = await stateAs(userC);
  check("Self-introduction creates the learner name", /Nice to meet you, Ada/i.test(r.text) && st.facts.find((f) => f.key === "name")?.value === "Ada", clip(r.text));
}

// 19 ── date without a year
{
  const r = await askAs(userC, "My exam is on 12 February.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "exam_date");
  check("Exam date without a year resolves to the next occurrence", f?.value === "2027-02-12" && /12 Feb 2027/.test(r.text), `${clip(r.text)} | stored=${f?.value}`);
}

// 20 ── natural-language correction + transactional supersession + decision trace
{
  const r = await askAs(userC, "My exam has been pushed back to 5 March.");
  const st = await stateAs(userC);
  const ex = st.facts.filter((x) => x.key === "exam_date");
  const upd = st.activity.find((a) => a.op === "updated" && a.key === "exam_date");
  const decision = st.traces[0]?.steps.find((x: any) => x.kind === "memory.decision" && /UPDATE exam_date/.test(x.label));
  check(
    "Natural-language correction supersedes with revision, receipt and decision trace",
    /5 Mar 2027/.test(r.text) && ex.length === 1 && ex[0].value === "2027-03-05" && ex[0].revision === 2 && !!upd?.receipt?.deleted && !!decision,
    `${clip(r.text)} | rev=${ex[0]?.revision} receiptDeleted=${upd?.receipt?.deleted} decision=${!!decision}`,
  );
}

// 21 ── hedged statement
{
  const r = await askAs(userC, "My exam might be in April.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "exam_date");
  check("Tentative statement is clarified, not stored", /tentative|won't store/i.test(r.text) && f?.value === "2027-03-05", clip(r.text));
}

// 22 ── multiple dates → clarify
{
  const r = await askAs(userC, "My exam is on 20 Jan 2027 or 5 Mar 2027.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "exam_date");
  check("Multiple dates in one message trigger clarification", /more than one date/i.test(r.text) && f?.value === "2027-03-05", clip(r.text));
}

// 23 ── relative date → clarify
{
  const r = await askAs(userC, "My exam is next Friday.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "exam_date");
  check("Relative date is clarified instead of guessed", /relative date|calendar date/i.test(r.text) && f?.value === "2027-03-05", clip(r.text));
}

// 24 ── weak-area paraphrase
{
  const r = await askAs(userC, "Cryptography is where I keep losing marks.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "weak_area");
  check("Weak-area paraphrase maps to domain/topic", f?.value === "Cryptography" && f?.area?.topic === "cryptography", `${clip(r.text)} | ${JSON.stringify(f?.area)}`);
}

// 25 ── preference: examples
{
  const r = await askAs(userC, "I prefer examples from financial services.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "explanation_style");
  check("Learning preference: examples", f?.value === "examples" && /example-led/i.test(r.text), `${clip(r.text)} | ${f?.value}`);
}

// 26 ── preference: quiz-first
{
  const r = await askAs(userC, "I work better when you ask me questions instead of explaining.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "explanation_style");
  check("Learning preference: quiz-first", f?.value === "quiz-first", `${clip(r.text)} | ${f?.value}`);
}

// 27 ── study budget
{
  await askAs(userC, "I can study 30 minutes a day.");
  const f = (await stateAs(userC)).facts.find((x) => x.key === "daily_minutes");
  check("Study budget stored", f?.value === "30", `daily_minutes=${f?.value}`);
}

// 28 ── identity guard
{
  const r = await askAs(userC, "Hi, I'm Chidi.", "s-new");
  const st = await stateAs(userC, "s-new");
  check("Different name on an existing profile is guarded against silent mixing", /saved for Ada|won't quietly mix/i.test(r.text) && st.facts.find((x) => x.key === "name")?.value === "Ada", clip(r.text));
}

// 29 ── selective forget: preferences
{
  const r = await askAs(userC, "Delete my study preferences.", "s-new");
  const st = await stateAs(userC, "s-new");
  const keys = st.facts.map((f) => f.key).sort().join(",");
  check("Selective forget removes preferences but keeps exam + weak area", /Forgotten/i.test(r.text) && keys === "exam_date,name,weak_area" && (r.receipts?.length ?? 0) === 2, `${clip(r.text)} | left=${keys}`);
}

// 30 ── forget variants
{
  const r1 = await askAs(userC, "Don't remember my exam date anymore.", "s-new");
  const left1 = (await stateAs(userC, "s-new")).facts.map((f) => f.key);
  await askAs(userC, "My exam is on 12 February 2027.", "s-new");
  const r2 = await askAs(userC, "I no longer want you keeping my exam information.", "s-new");
  const left2 = (await stateAs(userC, "s-new")).facts.map((f) => f.key);
  await askAs(userC, "My exam is on 12 February 2027.", "s-new");
  const r3 = await askAs(userC, "Remove the date I told you.", "s-new");
  const left3 = (await stateAs(userC, "s-new")).facts.map((f) => f.key);
  check(
    "Three natural-language forget variants erase only the exam date",
    !left1.includes("exam_date") && left1.includes("weak_area") && !left2.includes("exam_date") && left2.includes("weak_area") && !left3.includes("exam_date") && left3.includes("weak_area") && [r1, r2, r3].every((r) => /Forgotten/i.test(r.text)),
    `left after: ${left1.join(",")} / ${left2.join(",")} / ${left3.join(",")}`,
  );
}

// 31 ── forget everything
{
  const r = await askAs(userC, "Forget everything you know about me.", "s-new");
  const st = await stateAs(userC, "s-new");
  check("Forget everything erases all facts with receipts", st.facts.length === 0 && /erased all/i.test(r.text) && (r.receipts?.length ?? 0) >= 2, `${clip(r.text)} | left=${st.facts.length}`);
}

// 32 ── expanded secret screening
{
  const before = (await stateAs(userC, "s-new")).facts.length;
  const r1 = await askAs(userC, "Remember that my password is hunter2.", "s-new");
  const r2 = await askAs(userC, "My database URL is postgres://admin:s3cret@db.example.com/app", "s-new");
  const r3 = await askAs(userC, "My GitHub token is ghp_abcdefghijklmnopqrstuvwxyz0123456789", "s-new");
  const r4 = await askAs(userC, "Why is password hashing important?", "s-new");
  const after = (await stateAs(userC, "s-new")).facts.length;
  check(
    "Secret screening blocks password / DB URL / GitHub token without blocking normal questions",
    [r1, r2, r3].every((r) => /won't store/i.test(r.text)) && r4.trace.intent !== "blocked_secret" && before === after,
    `blocked=${[r1, r2, r3].map((r) => r.trace.intent).join(",")} · normal=${r4.trace.intent}`,
  );
}

// 33 ── two independent learners + selective deletion
{
  await askAs(userD, "Hi, I'm Chidi.");
  await askAs(userD, "My exam is on 5 March 2027.");
  await askAs(userD, "I'm weakest at network security.");
  await askAs(userC, "Hi, I'm Ada.");
  await askAs(userC, "My exam is on 12 February 2027.");
  await askAs(userC, "I'm weakest at cryptography.");
  const stC = await stateAs(userC);
  const stD = await stateAs(userD);
  const cExam = stC.facts.find((f) => f.key === "exam_date")?.value;
  const dExam = stD.facts.find((f) => f.key === "exam_date")?.value;
  const dWeak = stD.facts.find((f) => f.key === "weak_area")?.value;
  await askAs(userC, "Forget my exam date.");
  const afterC = await stateAs(userC);
  const afterD = await stateAs(userD);
  check(
    "Two learners stay isolated (Ada vs Chidi) through updates and deletion",
    cExam === "2027-02-12" && dExam === "2027-03-05" && dWeak === "Network security" && !afterC.facts.some((f) => f.key === "exam_date") && afterD.facts.find((f) => f.key === "exam_date")?.value === "2027-03-05" && afterD.facts.length === 3,
    `Ada=${cExam}/${stC.facts.find((f) => f.key === "weak_area")?.value} · Chidi=${dExam}/${dWeak} · after delete: Ada ${afterC.facts.length} facts, Chidi ${afterD.facts.length} facts`,
  );
}

// 34 ── restart persistence (fresh Node process reads the same Omega Memory file)
{
  const modUrl = pathToFileURL(path.join(ROOT, "src", "memory.ts")).href;
  const code = `import { listFacts } from ${JSON.stringify(modUrl)}; const f = await listFacts(${JSON.stringify(userD)}); console.log(JSON.stringify(f.map(x => [x.key, x.value])));`;
  let out = ""; let ok = false;
  try {
    out = execFileSync(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env }, encoding: "utf8", timeout: 30000 }).trim();
    const parsed = JSON.parse(out.split("\n").pop() || "[]");
    ok = parsed.some(([k, v]: any) => k === "exam_date" && v === "2027-03-05") && parsed.some(([k, v]: any) => k === "weak_area" && v === "Network security");
  } catch (e: any) { out = String(e?.message ?? e).slice(0, 140); }
  check("Facts survive a process restart (Omega Memory file persistence)", ok, out.slice(0, 160));
}

// 35 ── grounding verifier semantic check
{
  const draft = "Your weakest area is Cryptography.";
  const allowed = draft + "\nWeakest area Cryptography Weakest study area is Cryptography (General Security Concepts).";
  const good = verifyGrounded("Your weakest area is cryptography.", allowed);
  const bad1 = verifyGrounded("You are struggling significantly with cryptography and network security.", allowed);
  const bad2 = verifyGrounded("You are weak at cryptography because you find long explanations difficult.", allowed);
  check("Grounding verifier rejects unsupported qualitative additions", good.ok && !bad1.ok && !bad2.ok, `good=${good.ok} · bad1=${bad1.reason} · bad2=${bad2.reason}`);
}

// 36 ── Future AGI Agent Learning Kit artifact
{
  let ok = false; let detail = "artifact missing";
  try {
    const art = JSON.parse(fs.readFileSync(path.join(ROOT, "evals", "futureagi", "memento_task_eval.json"), "utf8"));
    ok = art.status === "passed" && art.kind === "agent-learning.artifact-evaluation.v1" && art.summary?.score >= 0.85;
    detail = `status=${art.status} score=${art.summary?.score} cases=${art.summary?.passed_case_count}/${art.summary?.case_count}`;
  } catch (e: any) { detail = String(e?.message ?? e).slice(0, 120); }
  check("Future AGI Agent Learning Kit eval-task artifact passed", ok, detail);
}

// ── privacy regression scans over every persisted file ──────────────────────
function persistedText(dir: string): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  const walk = (d: string) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p);
      else { try { out.push({ file: path.relative(dir, p), text: fs.readFileSync(p, "utf8") }); } catch { /* ignore */ } }
    }
  };
  walk(dir);
  return out;
}

// 37 ── blocked secrets are never persisted (traces are redacted before writing)
{
  const files = persistedText(EVAL_DATA);
  const canaries = ["sk-abcdef0123456789abcdef012345", "hunter2", "s3cret", "ghp_abcdefghijklmnopqrstuvwxyz0123456789"];
  const hits: string[] = [];
  for (const f of files) for (const c of canaries) if (f.text.includes(c)) hits.push(`${f.file}:${c.slice(0, 8)}…`);
  check("Blocked secrets never appear in any persisted file (traces, memory, ledger, progress)", hits.length === 0, hits.length ? `leaks: ${hits.join(", ")}` : `scanned ${files.length} persisted files · 0 leaks`);
}

// 38 ── forgotten values are purged from every persisted file (memory, ledger, traces)
{
  const userE = `eval-e-${runId}`;
  await askAs(userE, "My exam is on 17 April 2027.");
  await askAs(userE, "When is my exam?", "s2");
  const beforeFiles = persistedText(EVAL_DATA);
  const existedBefore = beforeFiles.some((f) => f.text.includes("2027-04-17"));
  const r = await askAs(userE, "Forget my exam date.");
  const st = await stateAs(userE);
  const files = persistedText(EVAL_DATA);
  const needles = ["2027-04-17", "17 Apr 2027", "17 April 2027"];
  const hits: string[] = [];
  for (const f of files) for (const n of needles) if (f.text.includes(n)) hits.push(`${f.file}:${n}`);
  const allVerified = (r.receipts?.length ?? 0) === 1 && r.receipts!.every((x: any) => x.deleted === true && x.verified === true);
  check(
    "Forgotten values are purged from every persisted file",
    existedBefore && st.facts.length === 0 && allVerified && hits.length === 0,
    `storedBefore=${existedBefore} · receiptsVerified=${allVerified} · filesScanned=${files.length} · leaks=${hits.length ? hits.join(", ") : "none"}`,
  );
  await resetLearner(userE);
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
await resetLearner(userC);
await resetLearner(userD);
void listFacts;

console.log(`\n${passed}/${checks.length} checks passing · wrote data/proof.json + docs/EVALS.md`);
process.exit(passed === checks.length ? 0 : 1);
