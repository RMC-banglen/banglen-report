// เพิ่มภาพแผนภาพ/กราฟ ที่เจ้านายวาดไว้ในสไลด์ (ตัดจากสไลด์) เข้าเคสที่เกี่ยวข้อง + คืนข้อความให้ตรงกับไฟล์เจ้านาย (ไม่ซ้ำกับภาพ)
// ใช้: node tools/add-case-diagrams-v4.cjs <โฟลเดอร์ที่มี diagram-<สไลด์>.png>
const fs=require('fs'),path=require('path');
const KEY=fs.readFileSync(path.join(__dirname,'..','qc.html'),'utf8').match(/SUPABASE_KEY = '([^']+)'/)[1];
const BASE='https://npxzerdirspwunuckcqr.supabase.co';const DIR=process.argv[2];
const H={apikey:KEY,Authorization:'Bearer '+KEY};const J={...H,'content-type':'application/json'};
// เลขเคส -> [ไฟล์, คำบรรยาย, (ข้อความที่แก้ให้ตรงเจ้านาย)]
const MAP={
 2:['diagram-4.png','Blow count ใน 30 ฟุต (ครั้ง)',{cause:'เดิมนับแค่ 10 ฟุตสุดท้าย จึงให้นับ 30 ฟุต พบว่ามากกว่า 700 ครั้ง สรุปว่าดินแข็งจริง'}],
 4:['diagram-8.png','งานเดียวกัน ปั้นจั่น 2 ตัว ผลต่างกัน',{result:'เสาไม่เฟลอีกเลย'}],
 6:['diagram-11.png','แผนภาพ (ไม่ตามสเกล)',{result:'ตอกลงได้อีก 1–2 ม. และ dynamic test ผ่าน'}],
 7:['diagram-12.png','แผนภาพ (วาดเอียงเกินจริงให้เห็นชัด)',{cause:'สาเหตุ: คาดว่าต่อเสาไม่ตรงแนว เพราะจุดต่อมีเอียง\nปัจจัยเสริม: ดินลึก ต้องต่อหลายท่อน รอยต่อเยอะ และหน้าตัดเล็กเมื่อเทียบกับความยาว'}],
 8:['diagram-13.png','ความลึกรอยเชื่อม เมื่อตอกได้ 14 ม.',{result:'ทดสอบผ่านหมด เสียไป 1 แสนกว่าบาท'}],
 9:['diagram-14.png','ตำแหน่งท่อนเสริมเหล็ก (แผนภาพ)',{problem:'ท่อนเสริมเหล็กถูกตอกลงด้านล่าง ไม่ได้อยู่ท่อนบนสุด'}],
 10:['diagram-15.png','หน้าตัดเสา: PC wire 5+12 เส้น (แผนภาพ)',{problem:'เสาเขื่อนตอกถูกต้อง แต่เสาสมอรั้งตอกสลับด้าน ทำให้รับโมเมนต์น้อยลง'}],
 11:['diagram-16.png','หน้างานจริง เทียบกับรายงาน',null],
};
(async()=>{
 const rows=await (await fetch(BASE+'/rest/v1/case_studies?select=id,seq,images,captions',{headers:H})).json();
 for(const [seq,[f,cap,patch]] of Object.entries(MAP)){
  const row=rows.find(r=>r.seq===Number(seq));if(!row){console.log('ไม่พบเคส',seq);continue;}
  const p='casestudy/v4-'+f;
  const up=await fetch(BASE+'/storage/v1/object/quality-images/'+p,{method:'POST',headers:{...H,'content-type':'image/png','x-upsert':'true','cache-control':'31536000'},body:fs.readFileSync(path.join(DIR,f))});
  if(!up.ok){console.error('อัปโหลดไม่สำเร็จ',f,up.status,await up.text());process.exit(3);}
  const u=BASE+'/storage/v1/object/public/quality-images/'+p;
  const images=[u,...(row.images||[]).filter(x=>x!==u)];const captions={...(row.captions||{}),[u]:cap};
  const r=await fetch(BASE+'/rest/v1/case_studies?id=eq.'+row.id,{method:'PATCH',headers:{...J,Prefer:'return=minimal'},body:JSON.stringify({images,captions,...(patch||{})})});
  if(!r.ok){console.error('บันทึกไม่ได้ เคส',seq,r.status,await r.text());process.exit(4);}
  console.log('เคส',seq,'← ภาพแผนภาพ (รวม',images.length,'รูป)');}
})();
