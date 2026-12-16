// สร้างหน้า setup-cube-plan.html (ปุ่มคัดลอก SQL + โค้ด Apps Script) จากไฟล์จริง
// รัน: node tools/make-copy-page.cjs   (รันใหม่ทุกครั้งที่แก้ supabase-cube-plan.sql หรือ paste-cube-plan-alert.gs)
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const items=[
  {id:'sql',title:'① SQL — รันใน Supabase (SQL Editor)',note:'คัดลอก → Supabase → SQL Editor → วาง → Run (รันซ้ำได้ ไม่พัง)',file:'supabase-cube-plan.sql'},
  {id:'gs', title:'② โค้ด Apps Script — วางต่อท้ายสคริปต์เดิม',note:'คัดลอก → Apps Script ผลลูกปูน → ไปท้ายไฟล์ (Ctrl+End) → วางต่อท้าย (ห้ามวางทับของเดิม) → บันทึก → รัน setupCubePlanAlert',file:'paste-cube-plan-alert.gs'},
];
const cards=items.map(it=>{
  const txt=fs.readFileSync(path.join(root,it.file),'utf8').replace(/\r\n/g,'\n');
  return `<div class="card"><h2>${it.title}</h2><div class="note">${it.note}</div>
<button class="copy" data-t="${it.id}">📋 คัดลอกทั้งหมด</button>
<pre id="${it.id}">${esc(txt)}</pre></div>`;}).join('\n');
const html=`<!DOCTYPE html>
<html lang="th"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>คัดลอกโค้ด — แผนเก็บลูกปูน</title>
<style>
:root{--bg:#f4f6fa;--card:#fff;--ink:#1f2733;--muted:#64748b;--line:#e2e8f0;--brand:#1a56db;--ok:#059669}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:'Sarabun','Noto Sans Thai',system-ui,sans-serif;font-size:16px;line-height:1.6}
.wrap{max-width:760px;margin:0 auto;padding:16px}h1{font-size:21px;margin:8px 0 12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin-bottom:16px}
h2{font-size:17px;margin:0 0 4px}.note{color:var(--muted);font-size:14px;margin-bottom:10px}
.copy{font-family:inherit;font-size:17px;font-weight:700;border:0;border-radius:10px;padding:12px 20px;background:var(--brand);color:#fff;cursor:pointer}
.copy.done{background:var(--ok)}
pre{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:12px;margin:12px 0 0;font-size:12.5px;line-height:1.55;overflow:auto;max-height:260px;white-space:pre}
</style></head><body><div class="wrap">
<h1>คัดลอกโค้ด — แผนเก็บลูกปูน</h1>
${cards}
</div>
<script>
document.querySelectorAll('.copy').forEach(function(b){b.onclick=function(){
  var el=document.getElementById(b.dataset.t),t=el.textContent;
  var ok=function(){b.textContent='✅ คัดลอกแล้ว';b.classList.add('done');setTimeout(function(){b.textContent='📋 คัดลอกทั้งหมด';b.classList.remove('done');},2500);};
  var fb=function(){var r=document.createRange();r.selectNodeContents(el);var s=getSelection();s.removeAllRanges();s.addRange(r);try{document.execCommand('copy');ok();}catch(e){alert('คัดลอกไม่สำเร็จ — เลือกข้อความในกรอบแล้วกด Ctrl+C');}s.removeAllRanges();};
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(ok,fb);}else fb();
};});
</script></body></html>`;
fs.writeFileSync(path.join(root,'setup-cube-plan.html'),html);
console.log('wrote setup-cube-plan.html',html.length);
