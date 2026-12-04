/* Render build: merge extras, patch index.html, generate /t /s pages, /send/ */
const fs=require("fs"), path=require("path"), crypto=require("crypto");
const root=process.cwd();
const rd=(p)=>fs.readFileSync(path.join(root,p),"utf8");
const wr=(p,s)=>{const full=path.join(root,p); fs.mkdirSync(path.dirname(full),{recursive:true}); fs.writeFileSync(full,s);};

/* 0) merge extras added after the sheet was parsed */
try{
  if(fs.existsSync(path.join(root,"guests-extra.json"))){
    const base=JSON.parse(rd("guests.json")), ex=JSON.parse(rd("guests-extra.json"));
    const seen=new Set((base.guests||[]).map(g=>g.k));
    for(const g of (ex.guests||[])) if(!seen.has(g.k)){ base.guests.push(g); seen.add(g.k); }
    fs.writeFileSync(path.join(root,"guests.json"), JSON.stringify(base));
    console.log("guests merged: "+base.guests.length);
  }
  if(fs.existsSync(path.join(root,"phones-extra.json"))){
    const base=JSON.parse(rd("phones.json")), ex=JSON.parse(rd("phones-extra.json"));
    Object.assign(base.phones||(base.phones={}), ex.phones||{});
    fs.writeFileSync(path.join(root,"phones.json"), JSON.stringify(base));
    console.log("phones merged: "+Object.keys(base.phones).length);
  }
}catch(e){ console.error("extras merge failed: "+e.message); process.exit(1); }

/* 1) index.html: hooks + roster */
let html=rd("index.html"); const before=html;
const HOOK="window.__bnfc={get S(){return S},set S(v){S=v},save:save,renderMini:renderMini,renderAdmin:renderAdmin,updateCamCount:updateCamCount,arrived:arrived};\n";
if(html.indexOf("__bnfc")===-1){
  const anchor="\nrenderMini();\n})();";
  if(html.indexOf(anchor)===-1){ console.error("anchor not found - refusing to change index.html"); process.exit(1); }
  html=html.replace(anchor,"\n"+HOOK+"renderMini();\n})();");
}
if(html.indexOf("sync.js")===-1){
  if(/<\/body>/i.test(html)) html=html.replace(/<\/body>/i,'  <script src="/sync.js" defer></script>\n</body>');
  else html+='\n<script src="/sync.js" defer></script>\n';
}
const gd=JSON.parse(rd("guests.json"));
const roster=(gd.guests||[]).map(g=>[String(g.t),String(g.s),String(g.c),String(g.k)]);
const line="const GUESTS="+JSON.stringify(roster)+";";
if(/const GUESTS=\[\[.*?\]\];/s.test(html)){
  html=html.replace(/const GUESTS=\[\[.*?\]\];/s,()=>line);
  console.log("roster synced from guests.json: "+roster.length+" tickets");
}else{ console.error("GUESTS array not found - scanner roster not synced"); process.exit(1); }

const ver=crypto.createHash("sha1").update(fs.readFileSync(path.join(root,"guests.json"))).digest("hex").slice(0,10);
wr("version.json", JSON.stringify({v:ver,at:new Date().toISOString(),tickets:(gd.guests||[]).length}));
html=html.split("__BNFC_VERSION__").join(ver);
if(html!==before) fs.writeFileSync(path.join(root,"index.html"),html);

/* 2) ticket pages */
const guests=gd.guests||[];
/* draw console pool: every real ticket with its token, so the console can only draw checked-in guests */
wr("entries.json", JSON.stringify(guests.filter(g=>g.k).map(g=>({t:String(g.t),n:Number(g.s),c:String(g.c||""),k:String(g.k)}))));
const tPage=rd("t.html"), sPage=rd("s.html");
const R2="https://pub-9ed2860515524d65bef009e5554d8c22.r2.dev/bnfc-tickets/";
const esc=(v)=>String(v==null?"":v).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const withOg=(tpl,title,desc,image)=>tpl.split("__OG_TITLE__").join(esc(title)).split("__OG_DESC__").join(esc(desc)).split("__OG_IMAGE__").join(esc(image));
const EVENT="BNFC 閃爍輝煌 12 周年慶祝晚宴｜2026 年 12 月 4 日（五）｜彩福皇宴（京瑞廣場 1 期 3/F）";
const byHolder={};
for(const g of guests){ const h=String(g.h||""); if(h)(byHolder[h]=byHolder[h]||[]).push(g); }
let tCount=0,sCount=0;
for(const g of guests){
  if(!g.k) continue;
  wr(path.join("t",String(g.k),"index.html"), withOg(tPage,"入場券 · 枱 "+g.t+" · "+g.s+" 號",EVENT+"。按入連結查看你的 QR 入場券（分會 "+g.c+"）。",R2+g.k+".jpg"));
  tCount++;
}
for(const [h,rows] of Object.entries(byHolder)){
  const first=rows[0];
  const title=rows.length>1? first.n+" 的入場券（"+rows.length+" 張）": first.n+" 的入場券";
  wr(path.join("s",h,"index.html"), withOg(sPage,title,EVENT+"。按入連結查看 QR 入場券。",R2+first.k+".jpg"));
  sCount++;
}
wr(path.join("send","index.html"), rd("send.html"));
console.log("ticket pages: "+tCount+" · holder pages: "+sCount+" · version "+ver);
