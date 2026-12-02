/* BNFC 晚宴報到 — 雲端同步（多部手機共用同一份紀錄）
 * inject.js 會做兩件事：1) 首頁末尾加 <script src="/sync.js" defer></script>
 *                      2) 把頁面內部狀態暴露成 window.__bnfc
 * 本機有新報到 → 上傳已報到名單（聯集）；每 3 秒拉回別人的報到；合併後重畫畫面。
 */
(function () {
  "use strict";
  var API = "https://bnfc-checkin-api.onrender.com";
  var LS = { gen: "bnfc_sync_gen_v1", dev: "bnfc_sync_dev_v1" };
  var stateKey = "bnfc_checkin_v8";

  function app() { return window.__bnfc || null; }
  function page() { var a = app(); return a ? a.S : null; }

  var gen = localStorage.getItem(LS.gen) || "";
  var dev = localStorage.getItem(LS.dev) || "";
  if (!dev) {
    dev = "m" + Math.random().toString(36).slice(2, 7);
    try { localStorage.setItem(LS.dev, dev); } catch (e) {}
  }
  var busy = false, dirty = false, resetting = false, pill = null, lastIn = 0, ready = false;

  function saveLocal() {
    var a = app();
    try { if (a && a.save) a.save(); } catch (e) {}
  }

  function repaint() {
    var a = app();
    if (!a) return;
    try { a.renderMini(); } catch (e) {}
    try {
      var v = document.getElementById("viewAdmin");
      if (v && !v.classList.contains("hidden")) a.renderAdmin();
    } catch (e) {}
    try { a.updateCamCount(); } catch (e) {}
  }

  function addLog(g, at) {
    var s = page();
    if (!s) return;
    if (!Array.isArray(s.logs)) s.logs = [];
    for (var i = 0; i < s.logs.length; i++) {
      if (s.logs[i] && s.logs[i].guestId === g.id) return;
    }
    s.logs.unshift({
      id: "s" + Math.random().toString(16).slice(2, 8),
      guestId: g.id, table: g.table, seat: g.seat, chapter: g.chapter, at: at
    });
    s.logs.sort(function (a, b) { return a.at < b.at ? 1 : (a.at > b.at ? -1 : 0); });
  }

  function arrived() {
    var s = page();
    if (!s || !s.guests) return 0;
    var n = 0;
    for (var i = 0; i < s.guests.length; i++) if (s.guests[i].status === "in") n++;
    return n;
  }

  function setPill(ok, label) {
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "bnfcCloudPill";
      pill.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:9998;font:600 10px/1.5 -apple-system,'PingFang HK','Microsoft JhengHei',sans-serif;padding:3px 8px;border-radius:99px;pointer-events:none;opacity:.9;transition:opacity .3s";
      document.body.appendChild(pill);
    }
    pill.textContent = label || (ok ? "● 雲端同步" : "● 只存本機");
    pill.style.background = ok ? "#e9f8f1" : "#fdecec";
    pill.style.color = ok ? "#12805c" : "#c62828";
    pill.style.border = "1px solid " + (ok ? "#bfe8d6" : "#f3c2c2");
  }

  function merge(items) {
    var s = page();
    if (!s || !s.guests || !Array.isArray(items)) return false;
    var byTok = {};
    for (var i = 0; i < items.length; i++) byTok[items[i][0]] = items[i][1];
    var changed = false;
    for (var j = 0; j < s.guests.length; j++) {
      var g = s.guests[j];
      var at = byTok[g.token];
      if (at && g.status !== "in") {
        g.status = "in";
        g.at = at;
        addLog(g, at);
        changed = true;
      }
    }
    if (changed) {
      saveLocal();
      repaint();
      lastIn = Math.max(lastIn, arrived());
    }
    return changed;
  }

  function snapshot() {
    var s = page();
    if (!s || !s.guests) return null;
    var out = [];
    for (var i = 0; i < s.guests.length; i++) {
      var g = s.guests[i];
      if (g.status === "in") out.push({ token: g.token, at: g.at || new Date().toISOString() });
    }
    return out;
  }

  function push() {
    if (!ready) return;   // 未同雲端對過版本，唔好把舊紀錄推上去
    if (busy) { dirty = true; return; }
    var items = snapshot();
    if (!items) return;
    if (!navigator.onLine) { setPill(false); return; }
    busy = true; dirty = false;
    fetch(API + "/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: items, dev: dev })
    }).then(function (r) {
      if (!r.ok) throw new Error("http " + r.status);
      return r.json();
    }).then(function (d) {
      setPill(true);
      if (d && d.gen) { gen = String(d.gen); try { localStorage.setItem(LS.gen, gen); } catch (e) {} }
    }).catch(function () {
      setPill(false);
    }).then(function () {
      busy = false;
      if (dirty) push();
    });
  }

  function doReset() {
    resetting = true;
    fetch(API + "/reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: "BNFC-2026-RESET" })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.gen) { gen = String(d.gen); try { localStorage.setItem(LS.gen, gen); } catch (e) {} }
      lastIn = 0;
    }).catch(function () {}).then(function () { resetting = false; });
  }

  function pull() {
    if (!navigator.onLine) { setPill(false); return; }
    fetch(API + "/state", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("http " + r.status);
      return r.json();
    }).then(function (d) {
      setPill(true);
      var s = page();
      if (!d || !d.ok || !s) return;
      if (d.gen && gen && String(d.gen) !== gen) {
        // 另一部手機按了「重設」→ 這部同步清空
        for (var i = 0; i < s.guests.length; i++) { s.guests[i].status = "out"; s.guests[i].at = null; }
        s.logs = [];
        lastIn = 0;
        saveLocal();
        repaint();
      }
      if (d.gen) { gen = String(d.gen); try { localStorage.setItem(LS.gen, gen); } catch (e) {} }
      merge(d.items || []);
      if (!ready) { ready = true; push(); }
    }).catch(function () { setPill(false); if (!ready) ready = true; });
  }

  // 攔截頁面儲存：偵測新報到（上傳）與「重設」（通知其他手機）
  var origSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    var out = origSet.apply(this, arguments);
    try {
      if (this === window.localStorage && typeof k === "string" && k.indexOf("bnfc_checkin") === 0) {
        if (resetting) return out;
        var s = page();
        if (!s || !s.guests) return out;
        var n = arrived();
        if (n === 0 && lastIn > 0) {
          lastIn = 0;
          doReset();
          return out;
        }
        if (n > lastIn) lastIn = n;
        push();
      }
    } catch (e) {}
    return out;
  };

  setInterval(pull, 3000);
  setInterval(function () { push(); }, 15000);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) pull();
  });
  setTimeout(function () {
    if (!app()) { setPill(false, "● 請重新載入頁面"); return; }
    lastIn = arrived();
    pull();
    push();
  }, 500);
})();
