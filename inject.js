/* Render 靜態網站建置時執行（可重複執行，不會重複加）：
 * 1) 把頁面內部狀態暴露成 window.__bnfc
 * 2) 首頁末尾加入 <script src="/sync.js" defer></script>
 */
const fs = require("fs");
const path = require("path");

const file = path.join(process.cwd(), "index.html");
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

if (html !== before) {
  fs.writeFileSync(file, html);
  console.log("index.html patched (" + (html.length - before.length) + " bytes added)");
} else {
  console.log("index.html already patched");
}
