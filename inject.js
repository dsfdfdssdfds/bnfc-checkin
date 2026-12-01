/* Render 靜態網站建置時執行：把 /sync.js 注入首頁（可重複執行，不會重複加） */
const fs = require("fs");
const path = require("path");

const file = path.join(process.cwd(), "index.html");
let html = fs.readFileSync(file, "utf8");

if (html.indexOf("sync.js") === -1) {
  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, '  <script src="/sync.js" defer></script>\n</body>');
  } else {
    html += '\n<script src="/sync.js" defer></script>\n';
  }
  fs.writeFileSync(file, html);
  console.log("sync.js injected into index.html");
} else {
  console.log("sync.js already present");
}
