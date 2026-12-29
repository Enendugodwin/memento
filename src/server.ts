/** Memento HTTP server — static UI + JSON API. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { handleTurn, getState, resetLearner, SUGGESTIONS } from "./coach.ts";
import { llmChat, llmInfo } from "./llm.ts";
import { DATA_DIR } from "./memory.ts";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "127.0.0.1";
const ROOT = path.resolve(import.meta.dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const PROOF_FILE = path.join(DATA_DIR, "proof.json");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(data);
}

async function readJson(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function readProof(): any | null {
  try {
    return JSON.parse(fs.readFileSync(PROOF_FILE, "utf8"));
  } catch {
    return null;
  }
}

function serveStatic(res: http.ServerResponse, urlPath: string): void {
  let rel = decodeURIComponent(urlPath.split("?")[0]);
  if (rel === "/" || rel === "") rel = "/index.html";
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("forbidden");
    return;
  }
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const p = url.pathname;

    if (req.method === "GET" && p === "/api/state") {
      const userId = url.searchParams.get("userId") ?? "godwin";
      const sessionId = url.searchParams.get("sessionId") ?? "default";
      const state = await getState(userId, sessionId);
      json(res, 200, { ok: true, state, suggestions: SUGGESTIONS, proof: readProof() });
      return;
    }

    if (req.method === "POST" && p === "/api/chat") {
      const body = await readJson(req);
      const message = String(body.message ?? "").trim();
      if (!message) {
        json(res, 400, { ok: false, error: "message is required" });
        return;
      }
      if (message.length > 2000) {
        json(res, 400, { ok: false, error: "message too long (max 2000 characters)" });
        return;
      }
      const reply = await handleTurn({
        userId: String(body.userId ?? "godwin"),
        sessionId: String(body.sessionId ?? "default"),
        message,
      });
      json(res, 200, { ok: true, reply });
      return;
    }

    if (req.method === "POST" && p === "/api/reset") {
      const body = await readJson(req);
      const userId = String(body.userId ?? "godwin");
      await resetLearner(userId);
      json(res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && p === "/api/proof") {
      json(res, 200, { ok: true, proof: readProof(), llm: llmInfo() });
      return;
    }

    if (req.method === "GET" && p === "/api/health") {
      json(res, 200, { ok: true, llm: llmInfo(), dataDir: DATA_DIR });
      return;
    }

    if (req.method === "GET") {
      serveStatic(res, p);
      return;
    }

    json(res, 405, { ok: false, error: "method not allowed" });
  } catch (e: any) {
    json(res, 500, { ok: false, error: String(e?.message ?? e) });
  }
});

server.listen(PORT, HOST, () => {
  const info = llmInfo();
  console.log(`Memento listening on http://${HOST}:${PORT}`);
  console.log(`LLM: ${info.provider} · ${info.model} @ ${info.baseUrl}`);
  // Pre-warm the local model so the first chat turn is snappy (keep_alive keeps it resident).
  void llmChat([{ role: "user", content: "Reply with OK" }], { maxTokens: 4, temperature: 0, timeoutMs: 60_000 }).then((r) => {
    console.log(`LLM warm-up: ${r.ok ? "ok" : "unavailable"} (${r.ms} ms)${r.ok ? "" : " — " + r.error}`);
  });
});
