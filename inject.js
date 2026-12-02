/* Render 靜態網站建置時執行（可重複執行，不會重複加）：
 * 1) 首頁注入 window.__bnfc 與 sync.js（多機報到同步）
 * 2) 依 guests.json 產生 /t/<入場碼>/ 與 /s/<持有人>/ 的靜態頁，
 *    另加 /send/ 入口，令短連結唔需要伺服器路由。
 */
const fs = require("fs");
const path = require("path");

const root = process.cwd();

/* ---------- 1. 首頁注入 ---------- */
const file = path.join(root, "index.html");
let html = fs.readFileSync(file, "utf8");
const before = html;

const HOOK =
  "window.__bnfc={get S(){return S},set S(v){S=v},save:save,renderMini:renderMini," +
  "renderAdmin:renderAdmin,updateCamCount:updateCamCount,arrived:arrived};\n";

if (html.indexOf("__bnfc") === -1) {
  const anchor = "\nrenderMini();\n})();";
  if (html.indexOf(anchor) === -1) {
    console.error("anchor not found - refusing to change index.html");
    process.exit(1);
  }
  html = html.replace(anchor, "\n" + HOOK + "renderMini();\n})();");
}

if (html.indexOf("sync.js") === -1) {
  if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, '  <script src="/sync.js" defer></script>\n</body>');
  else html += '\n<script src="/sync.js" defer></script>\n';
}

/* 名單以 guests.json 為準：建置時覆寫首頁內嵌的 GUESTS，
 * 令掃描器認得的入場碼永遠同實際發出嘅入場券一致。 */
try {
  const gd = JSON.parse(fs.readFileSync(path.join(root, "guests.json"), "utf8"));
  const roster = (gd.guests || []).map((g) => [String(g.t), String(g.s), String(g.c), String(g.k)]);
  const line = "const GUESTS=" + JSON.stringify(roster) + ";";
  if (/const GUESTS=\[\[.*?\]\];/s.test(html)) {
    html = html.replace(/const GUESTS=\[\[.*?\]\];/s, line);
    console.log("roster synced from guests.json: " + roster.length + " tickets");
  } else {
    console.error("GUESTS array not found - scanner roster not synced");
  }
} catch (e) {
  console.error("roster sync failed: " + e.message);
  process.exit(1);
}

/* ---------- 2b) 版本檔：頁面定期檢查，有新版就提示重新載入 ---------- */
{
  const crypto = require("crypto");
  const gd = JSON.parse(fs.readFileSync(path.join(root, "guests.json"), "utf8"));
  const ver = crypto
    .createHash("sha1")
    .update(fs.readFileSync(path.join(root, "guests.json")))
    .digest("hex")
    .slice(0, 10);
  fs.writeFileSync(
    path.join(root, "version.json"),
    JSON.stringify({ v: ver, at: new Date().toISOString(), tickets: (gd.guests || []).length })
  );
  html = html.split("__BNFC_VERSION__").join(ver);
  console.log("version " + ver);
}

if (html !== before) {
  fs.writeFileSync(file, html);
  console.log("index.html patched (" + (html.length - before.length) + " bytes added)");
} else {
  console.log("index.html already patched");
}

/* ---------- 2. 產生 /t/ 與 /s/ 短連結頁 ---------- */
try {
  const data = JSON.parse(fs.readFileSync(path.join(root, "guests.json"), "utf8"));
  const guests = data.guests || [];
  const tPage = fs.readFileSync(path.join(root, "t.html"), "utf8");
  const sPage = fs.readFileSync(path.join(root, "s.html"), "utf8");

  const R2 = "https://pub-9ed2860515524d65bef009e5554d8c22.r2.dev/bnfc-tickets/";
  const esc = (v) =>
    String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const withOg = (tpl, title, desc, image) =>
    tpl
      .split("__OG_TITLE__").join(esc(title))
      .split("__OG_DESC__").join(esc(desc))
      .split("__OG_IMAGE__").join(esc(image));

  const EVENT = "BNFC 閃爍輝煌 12 周年慶祝晚宴｜2026 年 12 月 4 日（五）｜彩福皇宴（京瑞廣場 1 期 3/F）";

  let tCount = 0, sCount = 0;
  const byHolder = {};
  for (const g of guests) {
    const h = String(g.h || "");
    if (h) (byHolder[h] = byHolder[h] || []).push(g);
  }

  for (const g of guests) {
    if (!g.k) continue;
    const dir = path.join(root, "t", String(g.k));
    fs.mkdirSync(dir, { recursive: true });
    const title = "入場券 · 枱 " + g.t + " · " + g.s + " 號";
    const desc = EVENT + "。按入連結查看你的 QR 入場券（分會 " + g.c + "）。";
    fs.writeFileSync(
      path.join(dir, "index.html"),
      withOg(tPage, title, desc, R2 + g.k + ".jpg")
    );
    tCount++;
  }

  for (const [h, rows] of Object.entries(byHolder)) {
    const first = rows[0];
    const hd = path.join(root, "s", h);
    fs.mkdirSync(hd, { recursive: true });
    const title =
      rows.length > 1
        ? first.n + " 的入場券（" + rows.length + " 張）"
        : first.n + " 的入場券";
    const desc = EVENT + "。按入連結查看 QR 入場券。";
    fs.writeFileSync(
      path.join(hd, "index.html"),
      withOg(sPage, title, desc, R2 + first.k + ".jpg")
    );
    sCount++;
  }

  const sendDir = path.join(root, "send");
  fs.mkdirSync(sendDir, { recursive: true });
  fs.writeFileSync(path.join(sendDir, "index.html"), fs.readFileSync(path.join(root, "send.html")));

  console.log("ticket pages: " + tCount + " · holder pages: " + sCount + " · send page ready");
} catch (e) {
  console.error("ticket page generation failed: " + e.message);
  process.exit(1);
}
