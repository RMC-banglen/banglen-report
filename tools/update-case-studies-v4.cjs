// อัปเดตชุด Case Study เป็นไฟล์ใหม่ของเจ้านาย (11 เคส): เพิ่มเคส 3 (ASP) + เลื่อนเลขเคสเดิม 3–10 เป็น 4–11 + แก้ชื่อลูกค้า "ไทเพรส"
// ใช้: node tools/update-case-studies-v4.cjs <โฟลเดอร์ ppt/media ของไฟล์ใหม่>
const fs=require('fs'),path=require('path');
const KEY=fs.readFileSync(path.join(__dirname,'..','qc.html'),'utf8').match(/SUPABASE_KEY = '([^']+)'/)[1];
const BASE='https://npxzerdirspwunuckcqr.supabase.co';const MEDIA=process.argv[2];
const H={apikey:KEY,Authorization:'Bearer '+KEY};const J={...H,'content-type':'application/json'};
const BY='นำเข้าจากไฟล์ Case Study v3';
const RENUM={ // ชื่อเรื่อง -> เลขเคสใหม่
 'เปลี่ยนมือวิน เสาก็ไม่เฟลอีกเลย':4,'ตัวส่งเสาหัวเรียบทำให้แรงกดเยื้องศูนย์':5,'Blow count ผ่าน แต่เสายังไม่ถึงดินแข็ง':6,
 'เสายาวแต่หน้าตัดเล็ก เสี่ยงเอียง':7,'รอยเชื่อมใกล้ผิวดิน ทำให้ seismic test ไม่ผ่าน':8,'ท่อนเสริมเหล็กถูกตอกลงไปอยู่ด้านล่าง':9,
 'ลวดสองปีกไม่เท่ากัน ตอกสลับด้านแล้วรับโมเมนต์น้อยลง':10,'เสาผ่าน 50 ตัน แต่หน้าสรุปรายงานไม่ตรงความลึกจริง':11};
const IMG=[['image3.png','BH-1: ดินแข็ง 18–19 ม.'],['image4.png','BH-2: 19.5 ม. หรือ 24–26 ม.'],['image5.png','ตารางรับน้ำหนัก BH-1: ดินแข็ง 18–19 ม. (เสาเข็มรูปตัวไอ)'],['image6.png','ตารางรับน้ำหนัก BH-2: 19–20 ม. หรือ 24–26 ม. (เสาเข็มรูปตัวไอ)'],['image2.png','ผล SPT ของทั้งสองหลุม (จากรายงานจริง)']];
const NEW={seq:3,category:'อ่านสภาพดิน',title:'ทำไมเสายาวต่างกันเยอะ? เพราะมีดินแข็ง 2 ชั้น',customer:'ASP',site:'ลำลูกกา ปทุมธานี',spec:'เจาะดิน 2 หลุม ห่างกันราว 50 ม.',status:'ปิดเคสแล้ว',
 problem:'มีข้อสงสัยว่าทำไมความยาวเสาเข็มแต่ละจุดต่างกันเยอะ',
 cause:'ดู boring log พบชั้นดินแข็ง 2 ชั้น\nหลุมแรก: BH-1 ดินแข็งที่ 18–19 ม. (SPT-N 54)\nหลุมสอง: BH-2 อาจหยุดที่ 19.5 ม. (SPT-N 42) หรือถ้าชั้นแข็งบาง ก็ตอกต่อถึง 25 ม. (SPT-N 45)',
 result:'คำตอบ: ดินแข็ง 2 ชั้น เสาหยุดได้ 2 ระดับ ความยาวจึงต่างกัน\n\nตารางรับน้ำหนัก (I26 ใน BH-2): หยุดที่ 19–20 ม. รับได้ 40–46 ตัน · ต่อถึง 25 ม. รับได้ 69 ตัน (F.S. 2.5)\n\nเทียบค่า SPT-N (ครั้ง/ฟุต) BH-1 / BH-2:\n16.5 ม.: 28 / 36\n18.0 ม.: 54 / 37\n19.5 ม.: 38 / 42\n21.0 ม.: 30 / 23\n22.5 ม.: 32 / 27\n24.0 ม.: 35 / 34\n25.5 ม.: 54 / 45',
 source:'รายงาน W Soiltesting (30 ก.ย. 68) ภาคผนวก ข และตารางที่ 4.2'};
(async()=>{
 const ex=await (await fetch(BASE+'/rest/v1/case_studies?select=id,title,seq,customer',{headers:H})).json();
 // 1) เลื่อนเลขเคสเดิม
 for(const x of ex){const n=RENUM[x.title];if(n==null||x.seq===n)continue;
  const body={seq:n};if(n===5)body.customer='ไทเพรส';
  const r=await fetch(BASE+'/rest/v1/case_studies?id=eq.'+x.id,{method:'PATCH',headers:{...J,Prefer:'return=minimal'},body:JSON.stringify(body)});
  if(!r.ok){console.error('แก้เลขเคสไม่ได้',x.title,r.status,await r.text());process.exit(2);}console.log('เลขเคส',x.seq,'→',n,x.title);}
 // 2) เพิ่มเคส 3 (ถ้ายังไม่มี)
 if(ex.some(x=>x.title===NEW.title)){console.log('เคส 3 มีอยู่แล้ว ข้าม');return;}
 const urls=[],caps={};
 for(const [f,cap] of IMG){const p='casestudy/v4-'+f;
  const up=await fetch(BASE+'/storage/v1/object/quality-images/'+p,{method:'POST',headers:{...H,'content-type':'image/png','x-upsert':'true','cache-control':'31536000'},body:fs.readFileSync(path.join(MEDIA,f))});
  if(!up.ok){console.error('อัปโหลดรูปไม่สำเร็จ',f,up.status,await up.text());process.exit(3);}
  const u=BASE+'/storage/v1/object/public/quality-images/'+p;urls.push(u);caps[u]=cap;}
 const r=await fetch(BASE+'/rest/v1/case_studies',{method:'POST',headers:{...J,Prefer:'return=minimal'},body:JSON.stringify({...NEW,images:urls,captions:caps,created_by:BY,whys:[],prevention:[],timeline:[],damage_amount:null})});
 if(!r.ok){console.error('เพิ่มเคส 3 ไม่ได้',r.status,await r.text());process.exit(4);}
 console.log('ลงแล้ว: เคส 3',NEW.title,'(รูป',urls.length,')');
})();
