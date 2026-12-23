// ใส่ "ปัญหาสั้นๆ" (บรรทัดเดียว) ของ 11 เคส ตามตารางภาพรวมของเจ้านาย — ต้องรัน supabase-case-studies.sql (คอลัมน์ brief) ก่อน
const fs=require('fs'),path=require('path');
const KEY=fs.readFileSync(path.join(__dirname,'..','qc.html'),'utf8').match(/SUPABASE_KEY = '([^']+)'/)[1];
const BASE='https://npxzerdirspwunuckcqr.supabase.co';const H={apikey:KEY,Authorization:'Bearer '+KEY,'content-type':'application/json'};
const B={1:'เสา 21 ม. ตอกไม่ถึงดินแข็ง',2:'เสาเฟลเกินเรทปกติ เพราะดินแข็ง',3:'สงสัยว่าทำไมเสาแต่ละจุดยาวต่างกันเยอะ',4:'เสาเฟลเยอะที่ปั้นจั่นตัวเดียว',5:'เสาเฟลขณะกดส่งหัวเสาลงใต้ดิน',6:'Blow count ผ่าน แต่รับน้ำหนักไม่ได้',7:'เสายาว 36 ม. เอียง 10 ต้น',8:'Seismic test ไม่ผ่านหลายต้น',9:'ท่อนเสริมเหล็กไปอยู่ด้านล่าง',10:'เสาสมอรั้งตอกสลับด้าน',11:'รายงานไม่ตรงความลึกที่ลงจริง'};
(async()=>{
 const t=await fetch(BASE+'/rest/v1/case_studies?select=brief&limit=1',{headers:H});if(!t.ok){console.error('ยังไม่มีคอลัมน์ brief — รัน supabase-case-studies.sql ก่อน');process.exit(2);}
 for(const [seq,brief] of Object.entries(B)){const r=await fetch(BASE+'/rest/v1/case_studies?seq=eq.'+seq,{method:'PATCH',headers:{...H,Prefer:'return=minimal'},body:JSON.stringify({brief})});console.log('เคส',seq,r.status);}
})();
