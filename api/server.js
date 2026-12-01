/* BNFC 12 周年晚宴 — 報到同步後台（無需資料庫）
 * 三部（或多部）掃描手機共用同一份報到紀錄。
 * 伺服器只做「聯集」：任何手機送上來的報到紀錄都會保留，較早的時間為準。
 * 記憶體 + 本機快照；就算伺服器重啟，任何一部手機重新開啟頁面就會把完整紀錄補回。
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 10000;
const RESET_KEY = process.env.RESET_KEY || "BNFC-2026-RESET";
const SNAP = path.join(__dirname, "state.json");

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type",
  "cache-control": "no-store"
};

let items = new Map(); // token -> ms
let gen = "1";

try {
  const raw = JSON.parse(fs.readFileSync(SNAP, "utf8"));
  if (raw && raw.items) {
    for (const k of Object.keys(raw.items)) items.set(k, Number(raw.items[k]) || Date.now());
    if (raw.gen) gen = String(raw.gen);
    console.log("restored " + items.size + " records, gen " + gen);
  }
} catch (e) {}

let snapTimer = null;
function persist() {
  if (snapTimer) return;
  snapTimer = setTimeout(() => {
    snapTimer = null;
    const obj = { gen, items: {} };
    items.forEach((v, k) => { obj.items[k] = v; });
    fs.writeFile(SNAP, JSON.stringify(obj), () => {});
  }, 400);
}

function send(res, code, obj) {
  res.writeHead(code, Object.assign({ "content-type": "application/json; charset=utf-8" }, CORS));
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let buf = "", size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 2 * 1024 * 1024) { reject(new Error("too large")); req.destroy(); return; }
      buf += c;
    });
    req.on("end", () => {
      if (!buf) return resolve({});
      try { resolve(JSON.parse(buf)); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function merge(list) {
  let added = 0;
  for (const it of list) {
    if (!it || typeof it.token !== "string" || !it.token) continue;
    const token = it.token.trim();
    if (!token) continue;
    let at = Date.parse(it.at);
    if (!Number.isFinite(at)) at = Date.now();
    const cur = items.get(token);
    if (cur === undefined) { items.set(token, at); added++; }
    else if (at < cur) items.set(token, at);
  }
  if (added) persist();
  return added;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname.replace(/\/+$/, "") || "/";

  if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }

  try {
    if (p === "/health") {
      return send(res, 200, { ok: true, service: "bnfc-checkin-api", total: items.size, gen, time: new Date().toISOString() });
    }

    if (p === "/state") {
      const out = [];
      items.forEach((at, token) => out.push([token, new Date(at).toISOString()]));
      return send(res, 200, { ok: true, gen, total: out.length, items: out });
    }

    if ((p === "/sync" || p === "/checkin") && req.method === "POST") {
      const body = await readBody(req);
      const list = Array.isArray(body.items) ? body.items : [];
      const added = merge(list.slice(0, 1200));
      return send(res, 200, { ok: true, accepted: list.length, added, total: items.size, gen });
    }

    if (p === "/reset" && req.method === "POST") {
      const body = await readBody(req);
      if (String(body.key || "") !== RESET_KEY) return send(res, 403, { ok: false, error: "bad key" });
      items = new Map();
      gen = String(Number(gen) + 1 || Date.now());
      persist();
      return send(res, 200, { ok: true, gen, total: 0 });
    }

    if (p === "/") {
      return send(res, 200, { ok: true, service: "bnfc-checkin-api", hint: "GET /state · POST /sync · POST /reset" });
    }

    return send(res, 404, { ok: false, error: "not found" });
  } catch (e) {
    return send(res, 500, { ok: false, error: String((e && e.message) || e) });
  }
});

server.listen(PORT, () => console.log("bnfc-checkin-api listening on " + PORT + " (" + items.size + " records)"));
