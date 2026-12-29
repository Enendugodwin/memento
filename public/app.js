/* Memento UI — vanilla ES module */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const state = {
  userId: localStorage.getItem("memento.userId") || "godwin",
  sessionId: crypto.randomUUID(),
  data: null,
  proof: null,
  suggestions: [],
  busy: false,
  freshSession: false,
  lastQuizCard: null,
  messages: [],
};

const el = {
  learnerName: $("#learnerName"),
  learnerMeta: $("#learnerMeta"),
  newLearnerBtn: $("#newLearnerBtn"),
  domainBars: $("#domainBars"),
  overallPct: $("#overallPct"),
  examChip: $("#examChip"),
  newSessionBtn: $("#newSessionBtn"),
  resetBtn: $("#resetBtn"),
  modelName: $("#modelName"),
  sessionLabel: $("#sessionLabel"),
  sessionPill: $("#sessionPill"),
  helpBtn: $("#helpBtn"),
  chatScroll: $("#chatScroll"),
  hero: $("#hero"),
  messages: $("#messages"),
  suggestions: $("#suggestions"),
  composer: $("#composer"),
  input: $("#input"),
  sendBtn: $("#sendBtn"),
  factCount: $("#factCount"),
  memorySub: $("#memorySub"),
  factsList: $("#factsList"),
  ledgerList: $("#ledgerList"),
  traceSub: $("#traceSub"),
  traceSteps: $("#traceSteps"),
  proofSub: $("#proofSub"),
  proofBody: $("#proofBody"),
  toast: $("#toast"),
};

// ── tiny helpers ────────────────────────────────────────────────────────────
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function h(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function fmtTime(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}
function fmtDay(iso) {
  try {
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  } catch { return iso; }
}
function shortId(id) { return String(id || "").replace(/^mem_/, "").slice(0, 8); }
function daysFromToday(iso) {
  if (!state.data?.today) return null;
  const a = Date.parse(`${iso}T00:00:00Z`);
  const b = Date.parse(`${state.data.today}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((a - b) / 86400000);
}
let toastTimer = null;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2600);
}

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "content-type": "application/json" }, ...opts });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

// ── data loading ────────────────────────────────────────────────────────────
async function loadState() {
  const q = new URLSearchParams({ userId: state.userId, sessionId: state.sessionId });
  const body = await api(`/api/state?${q}`);
  state.data = body.state;
  state.proof = body.proof;
  state.suggestions = body.suggestions || [];
  renderRails();
  renderSuggestions();
}

// ── rails ───────────────────────────────────────────────────────────────────
function renderRails() {
  const d = state.data;
  if (!d) return;
  const nameFact = d.facts.find((f) => f.key === "name");
  el.learnerName.textContent = nameFact ? nameFact.value : d.userId;
  el.learnerMeta.textContent = `memory scoped to “${d.userId}” · ${d.facts.length} fact${d.facts.length === 1 ? "" : "s"}`;
  el.modelName.textContent = d.llm?.model || "local";
  renderMastery(d);
  renderExamChip(d);
  renderFacts(d);
  renderLedger(d);
  renderTrace(d);
  renderProof();
}

function renderMastery(d) {
  const p = d.progress;
  el.overallPct.textContent = p.totalAttempts ? `${p.correct ?? p.totalCorrect}/${p.totalAttempts} · ${p.overallPct}%` : "no evidence yet";
  el.domainBars.innerHTML = "";
  for (const dom of p.domains) {
    const row = h("div", "dom-row");
    if (p.weakest && p.weakest.id === dom.id && dom.attempted > 0 && dom.pct < 100) row.classList.add("weak");
    const top = h("div", "dom-top");
    top.append(h("span", "dom-name", dom.short), h("span", "dom-pct", dom.attempted ? `${dom.correct}/${dom.attempted} · ${dom.pct}%` : "untested"));
    const track = h("div", "dom-track");
    const fill = h("div", "dom-fill");
    if (dom.attempted) {
      fill.style.width = `${Math.max(4, dom.pct)}%`;
      if (dom.pct < 40) fill.classList.add("vlow");
      else if (dom.pct < 60) fill.classList.add("low");
    } else fill.style.width = "0%";
    track.append(fill);
    row.append(top, track);
    el.domainBars.append(row);
  }
}

function renderExamChip(d) {
  const exam = d.facts.find((f) => f.key === "exam_date");
  if (!exam) { el.examChip.innerHTML = ""; return; }
  const days = daysFromToday(exam.value);
  const when = days === null ? "" : days >= 0 ? ` · in ${days} day${days === 1 ? "" : "s"}` : " · past";
  el.examChip.innerHTML = `<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 8.5h14M7 3v3M13 3v3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span>Exam <b>${esc(exam.display)}</b>${esc(when)}</span>`;
}

function renderFacts(d) {
  el.factCount.textContent = String(d.facts.length);
  el.memorySub.textContent = d.facts.length ? `${d.facts.length} active record${d.facts.length === 1 ? "" : "s"} in Omega Memory` : "Nothing stored yet";
  el.factsList.innerHTML = "";
  if (!d.facts.length) {
    el.factsList.append(h("div", "empty", "Empty memory. Say “My exam is on 20 January 2027” or “I’m weakest at cryptography” — or switch to a new learner to see how isolation works."));
    return;
  }
  for (const f of d.facts) {
    const card = h("div", "fact");
    card.dataset.id = f.id;
    card.append(h("div", "fact-key", f.key.replace(/_/g, " ")));
    card.append(h("div", "fact-value", f.display));
    const meta = h("div", "fact-meta");
    meta.append(h("span", "", `learned ${fmtTime(f.createdAt)}`), h("span", "mono", `Ω ${shortId(f.id)}${f.revision > 1 ? ` · rev ${f.revision}` : ""}`));
    card.append(meta);
    card.title = f.content;
    el.factsList.append(card);
  }
}

function renderLedger(d) {
  el.ledgerList.innerHTML = "";
  if (!d.activity.length) {
    el.ledgerList.append(h("div", "empty", "Every remember, update, erase and blocked secret write is logged here."));
    return;
  }
  for (const a of d.activity) {
    const item = h("div", "ledger-item");
    item.append(h("span", `ledger-dot ${a.op}`));
    const body = h("div", "ledger-body");
    let line = "";
    if (a.op === "remembered") line = `Remembered <b>${esc(a.label)}</b>: ${esc(a.value || "")}`;
    else if (a.op === "updated") line = `Updated <b>${esc(a.label)}</b>: ${esc(a.previous || "")} → ${esc(a.value || "")}`;
    else if (a.op === "forgotten") line = `Forgot <b>${esc(a.label)}</b> · ${a.receipt?.deleted && a.receipt?.verified ? "record erased · verified" : "record erased"}`;
    else line = `Blocked a write: ${esc(a.label)}`;
    body.append(Object.assign(h("div", "ledger-line"), { innerHTML: line }));
    const bits = [fmtTime(a.at)];
    if (a.receipt) bits.push(a.receipt.deleted ? `receipt ✓ sha256 ${String(a.receipt.contentSha256 || "").slice(0, 10)}…` : "receipt ✗");
    if (a.note) bits.push(a.note);
    body.append(h("div", "ledger-sub", bits.join(" · ")));
    item.append(body);
    el.ledgerList.append(item);
  }
}

function renderTrace(d) {
  const t = d.traces[0];
  el.traceSteps.innerHTML = "";
  if (!t) {
    el.traceSub.textContent = "Ask something to see each step";
    el.traceSteps.append(h("div", "empty", "Each turn is traced: intent → Omega Memory search → tool → optional LLM rephrase → verifier."));
    return;
  }
  el.traceSub.textContent = `${t.intent} · ${t.ms} ms`;
  const head = h("div", "trace-head");
  head.append(h("span", "badge teal", t.intent), h("span", "q", `“${t.user}”`), h("span", "meta", `${t.ms} ms`));
  el.traceSteps.append(head);
  for (const s of t.steps) {
    const step = h("div", "trace-step");
    step.dataset.kind = s.kind;
    const rail = h("div", "trace-rail");
    rail.append(h("span", "trace-dot"));
    const body = h("div", "trace-body");
    const label = h("div", "trace-label");
    label.append(h("span", "trace-kind", s.kind), h("span", "", s.label));
    body.append(label);
    if (s.detail) body.append(h("div", "trace-detail", s.detail));
    step.append(rail, body);
    el.traceSteps.append(step);
  }
}

function renderProof() {
  el.proofBody.innerHTML = "";
  const p = state.proof;
  if (!p) {
    el.proofSub.textContent = "No proof run yet";
    el.proofBody.append(h("div", "empty", "Run `npm run eval` to execute the end-to-end judge checks (recall in a new session, fact update, quiz scoring, forget receipt, honest refusals, secret guard, tenant isolation)."));
    return;
  }
  el.proofSub.textContent = `generated ${fmtTime(p.at)} · model ${p.model || "—"}`;
  const sum = h("div", "proof-summary");
  const score = h("div", "proof-score", "");
  score.innerHTML = `${p.passed}<small>/${p.total} checks passing</small>`;
  sum.append(score);
  el.proofBody.append(sum);
  const list = h("div", "proof-list");
  for (const c of p.checks || []) {
    const item = h("div", `proof-item ${c.pass ? "pass" : "fail"}`);
    item.append(h("span", "mark", c.pass ? "✓" : "✗"));
    const b = h("div", "");
    b.append(h("div", "t", c.name), h("div", "d", c.detail || ""));
    item.append(b);
    list.append(item);
  }
  el.proofBody.append(list);
  el.proofBody.append(h("div", "proof-note", "These checks drive the real coach end-to-end (not mocks): Omega Memory recall across sessions, revisioned supersession + decision trace, clarification of ambiguous dates, verifiable deletion receipts, selective forgetting, secret blocking with privacy scans of persisted files, two-learner isolation, process-restart persistence, semantic rewrite rejection, and a Future AGI Agent Learning Kit eval-task artifact (passed, 0.8787)."));
}

function renderSuggestions() {
  el.suggestions.innerHTML = "";
  const facts = state.data?.facts || [];
  const hasExam = facts.some((f) => f.key === "exam_date");
  const hasWeak = facts.some((f) => f.key === "weak_area");
  const chips = state.suggestions.filter((s) => {
    if (/exam is on/i.test(s)) return !hasExam;
    if (/weakest at/i.test(s)) return !hasWeak;
    if (/^forget my exam date/i.test(s)) return hasExam;
    return true;
  });
  for (const s of chips) {
    const b = h("button", "chip", s);
    b.type = "button";
    b.addEventListener("click", () => sendMessage(s));
    el.suggestions.append(b);
  }
}

// ── chat rendering ──────────────────────────────────────────────────────────
function hideHero() { el.hero.classList.add("hidden"); }
function showHero() { el.hero.classList.remove("hidden"); }

function scrollChat() {
  requestAnimationFrame(() => { el.chatScroll.scrollTop = el.chatScroll.scrollHeight; });
}

function attachCitations(container, citations) {
  if (!citations?.length) return;
  const row = h("div", "cite-row");
  for (const c of citations) {
    const chip = h("button", "cite");
    chip.type = "button";
    chip.title = `${c.content}\n· Omega Memory ${c.id}`;
    chip.innerHTML = `<b>${esc(c.label)}</b> ${esc(c.display)} <span>· ${esc(fmtTime(c.learnedAt))}</span>`;
    chip.addEventListener("click", () => flashFact(c.id));
    row.append(chip);
  }
  container.append(row);
}

function flashFact(id) {
  switchTab("memory");
  const node = el.factsList.querySelector(`.fact[data-id="${CSS.escape(id)}"]`);
  if (node) {
    node.classList.remove("flash");
    void node.offsetWidth;
    node.classList.add("flash");
    node.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

function appendUser(text) {
  hideHero();
  const msg = h("div", "msg user");
  msg.append(h("div", "avatar", "You"));
  const body = h("div", "msg-body");
  body.append(h("div", "bubble", text));
  msg.append(body);
  el.messages.append(msg);
  scrollChat();
}

function typingBubble() {
  const msg = h("div", "msg bot");
  msg.append(h("div", "avatar", "M"));
  const body = h("div", "msg-body");
  const t = h("div", "typing");
  t.append(h("i"), h("i"), h("i"), h("span", "", "checking memory, then verifying the reply…"));
  body.append(t);
  msg.append(body);
  el.messages.append(msg);
  scrollChat();
  return msg;
}

function buildQuizCard(quiz) {
  const card = h("div", "quiz-card");
  const top = h("div", "quiz-top");
  top.append(h("span", "quiz-tag", `Practice · ${quiz.domainName}`), h("span", "badge", `picked: ${quiz.reason}`));
  card.append(top);
  card.append(h("div", "quiz-q", quiz.question));
  const opts = h("div", "quiz-opts");
  const letters = ["A", "B", "C", "D"];
  quiz.options.forEach((opt, idx) => {
    const b = h("button", "quiz-opt");
    b.type = "button";
    b.dataset.choice = String(idx);
    b.append(h("span", "letter", letters[idx]), h("span", "", opt));
    b.addEventListener("click", () => {
      if (state.busy) return;
      $$(".quiz-opt", card).forEach((x) => { x.disabled = true; });
      b.classList.add("chosen");
      sendMessage(letters[idx]);
    });
    opts.append(b);
  });
  card.append(opts);
  return card;
}

function markQuizResult(result) {
  const card = state.lastQuizCard;
  if (!card) return;
  $$(".quiz-opt", card).forEach((b) => {
    b.disabled = true;
    const idx = Number(b.dataset.choice);
    if (idx === result.answer) b.classList.add("correct");
    if (idx === result.choice && !result.correct) b.classList.add("wrong");
  });
  state.lastQuizCard = null;
}

function appendAssistant(reply, opts = {}) {
  const msg = h("div", "msg bot");
  msg.append(h("div", "avatar", "M"));
  const body = h("div", "msg-body");
  const bubble = h("div", "bubble");
  bubble.textContent = reply.text;
  body.append(bubble);

  // meta badges (hidden for welcome)
  if (!opts.welcome) {
    const meta = h("div", "msg-meta");
    if (reply.quizResult) {
      meta.append(h("span", `badge ${reply.quizResult.correct ? "green" : "red"}`, reply.quizResult.correct ? "Correct" : "Not quite"));
      meta.append(h("span", "badge amber", `${reply.quizResult.domainName}: ${reply.quizResult.mastery.correct}/${reply.quizResult.mastery.attempted} · ${reply.quizResult.mastery.pct}%`));
      markQuizResult(reply.quizResult);
    } else if (reply.llm?.used) {
      meta.append(h("span", "badge teal", "LLM rephrased · verifier ✓"));
      meta.append(h("span", "badge", `grounded in ${reply.citations.length} record${reply.citations.length === 1 ? "" : "s"}`));
    } else if (reply.citations?.length) {
      meta.append(h("span", "badge teal", "grounded in memory"));
    }
    if (reply.memoryChanged) meta.append(h("span", "badge amber", "memory updated"));
    if (meta.childElementCount) body.append(meta);
  }

  if (reply.quiz) {
    const card = buildQuizCard(reply.quiz);
    state.lastQuizCard = card;
    body.append(card);
  }
  attachCitations(body, reply.citations);

  if (reply.receipts?.length) {
    for (const r of reply.receipts) {
      const box = h("div", "receipt");
      const title = h("div", "r-title");
      title.innerHTML = `<svg viewBox="0 0 20 20" width="13" height="13"><path d="M4 5h12v10H4z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 10l2.2 2.2L13.5 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg> Verifiable deletion receipt`;
      box.append(title);
      box.append(h("div", "", `record ${esc(r.recordId)}`));
      box.append(h("div", "r-ok", `deleted=${String(r.deleted)} · found=${String(r.found)}${r.verified ? " · verified=true" : ""} · ${esc(fmtTime(r.deletedAt))}`));
      box.append(h("div", "", `sha256 ${esc(r.contentSha256)}`));
      body.append(box);
    }
  }

  msg.append(body);
  el.messages.append(msg);
  scrollChat();
  state.messages.push({ role: "assistant", reply });
}

// ── send flow ───────────────────────────────────────────────────────────────
async function sendMessage(text) {
  const message = String(text || "").trim();
  if (!message || state.busy) return;
  state.busy = true;
  el.sendBtn.disabled = true;
  el.input.value = "";
  appendUser(message);
  const typing = typingBubble();
  try {
    const body = await api("/api/chat", {
      method: "POST",
      body: JSON.stringify({ userId: state.userId, sessionId: state.sessionId, message }),
    });
    typing.remove();
    appendAssistant(body.reply);
    await loadState();
    for (const c of body.reply.citations || []) flashFact(c.id);
  } catch (e) {
    typing.remove();
    appendAssistant({ text: `I couldn't reach the coach (${e.message}). Is the server running?`, citations: [] });
  } finally {
    state.busy = false;
    el.sendBtn.disabled = false;
    el.input.focus();
  }
}

// ── session / learner actions ───────────────────────────────────────────────
async function startFreshSession(opts = {}) {
  state.sessionId = crypto.randomUUID();
  state.lastQuizCard = null;
  el.messages.innerHTML = "";
  if (opts.hideHero) hideHero(); else showHero();
  el.sessionPill.classList.add("fresh");
  el.sessionLabel.textContent = `new session ${state.sessionId.slice(0, 6)} · memory persists`;
  await loadState();
  appendAssistant({ text: state.data.welcome.text, citations: state.data.welcome.citations }, { welcome: true });
  if (opts.toast) toast(opts.toast);
}

async function newLearner() {
  const raw = prompt("Learner id for a fresh memory (letters, numbers, - or _):", "judge");
  if (raw === null) return;
  const id = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || "judge";
  state.userId = id;
  localStorage.setItem("memento.userId", id);
  await startFreshSession({ hideHero: true, toast: `Switched to learner “${id}” — empty memory` });
}

async function resetCurrent() {
  if (!confirm(`Erase all memory, quiz progress and the ledger for learner “${state.userId}”?`)) return;
  try {
    await api("/api/reset", { method: "POST", body: JSON.stringify({ userId: state.userId }) });
    await startFreshSession({ hideHero: true, toast: "Demo reset — memory, progress and ledger erased" });
  } catch (e) {
    toast(`Reset failed: ${e.message}`);
  }
}

function switchTab(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${name}`));
}

// ── wiring ──────────────────────────────────────────────────────────────────
el.composer.addEventListener("submit", (e) => {
  e.preventDefault();
  sendMessage(el.input.value);
});
el.newSessionBtn.addEventListener("click", () => startFreshSession({ hideHero: true, toast: "New session started — stored memory persists" }));
el.newLearnerBtn.addEventListener("click", newLearner);
el.resetBtn.addEventListener("click", resetCurrent);
el.helpBtn.addEventListener("click", () => sendMessage("help"));
$$(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));

(async function init() {
  try {
    await loadState();
    el.sessionLabel.textContent = `session ${state.sessionId.slice(0, 6)} · memory persists`;
    appendAssistant({ text: state.data.welcome.text, citations: state.data.welcome.citations }, { welcome: true });
    el.input.focus();
  } catch (e) {
    appendAssistant({ text: `Couldn't load state: ${e.message}`, citations: [] });
  }
})();
