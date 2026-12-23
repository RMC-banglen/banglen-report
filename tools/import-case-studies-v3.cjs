// นำเข้า Case Study ปัญหาเสาเข็ม 10 เคส (ไฟล์ v3 ของเจ้านาย) เข้าตาราง case_studies
// ใช้: node tools/import-case-studies-v3.cjs <โฟลเดอร์รูปที่แตก pptx ไว้ (ppt/media)>
// - ต้องรัน supabase-case-studies.sql ก่อน (มีคอลัมน์ seq/period/spec/result/source)
// - ข้ามเคสที่ชื่อเรื่องซ้ำกับที่มีอยู่ (รันซ้ำได้) · ไม่แตะ/ไม่ลบแถวเดิม
const fs=require('fs'),path=require('path');
const KEY=fs.readFileSync(path.join(__dirname,'..','qc.html'),'utf8').match(/SUPABASE_KEY = '([^']+)'/)[1];
const BASE='https://npxzerdirspwunuckcqr.supabase.co';
const MEDIA=process.argv[2];
if(!MEDIA){console.error('ระบุโฟลเดอร์ media');process.exit(1);}
const H={apikey:KEY,Authorization:'Bearer '+KEY};
const BY='นำเข้าจากไฟล์ Case Study v3';
const IMG={ // ไฟล์รูป -> คำบรรยาย
  'image-3-1.png':'Boring log BH-01 ช่วงความลึก 14–25 ม.',
  'image-7-1.jpg':'เครื่องกดเสา','image-7-2.jpg':'ตัวส่งเสาเดิม: หัวเรียบ',
  'image-14-1.png':'Borehole log หลุม BH-1 ช่วง 16–30 ม.','image-14-2.png':'ตารางรับน้ำหนักเสาเข็มตอก BH-1 (F.S. 2.5)',
  'image-15-1.png':'หน้าสรุปผลการทดสอบ (หน้า 4)','image-15-2.png':'ภาคผนวก CAPWAP (หน้า 2-2): Depth Below Grade','image-15-3.png':'กราฟน้ำหนักกับการทรุดตัว (หน้า 5)'};
const G={soil:'อ่านสภาพดิน',eq:'อุปกรณ์และทีมตอก',joint:'รอยต่อเสา',special:'เสาสั่งพิเศษ',report:'รายงานและหลักฐาน'};
const CASES=[
 {seq:1,category:G.soil,title:'Boring log ช่วยให้ไม่ต้องเปลี่ยนเสาและปั้นจั่น',customer:'สแกนอินเตอร์',period:'พ.ย. 69',case_date:'2026-11-01',spec:'I22 ยาว 21 ม. ประมาณ 20 ต้น',status:'ปิดเคสแล้ว',
  problem:'ตอกต้นแรกไม่ถึงดินแข็ง หน้างานเสนอเปลี่ยนเป็น 27 ม. ซึ่งต้องใช้เสา I26 และปั้นจั่นใหญ่ขึ้น',
  cause:'ดู boring log แล้ว ไม่น่าเกิน 24–25 ม.',action:'แจ้งลูกค้าให้ลองตอก เพิ่มแค่ความยาว ใช้ปั้นจั่นเดิม',result:'ตอกจริงได้ที่ 25 ม. ค่าใช้จ่ายน้อยกว่า',
  lesson:'ถ้าดู boring log ไม่เป็น เอามาปรึกษาก่อน อย่าสรุปเอง',source:'Boring log BH-01 ช่วงความลึก 14–25 ม. (รายงาน Boulter Stewart, ส.ค. 69)',images:['image-3-1.png']},
 {seq:2,category:G.soil,title:'นับ blow count 30 ฟุต เปลี่ยน “ดินแข็ง” ให้เป็นตัวเลข',customer:'ไอยราวาณิชย์',period:'ธ.ค. 68',case_date:'2025-12-01',spec:'I26 มอก.',status:'ปิดเคสแล้ว',
  problem:'เสาเฟลเกินเรทปกติ 1 ใน 100 หน้างานแจ้งว่าดินแข็ง แต่แต่ละคนคิดไม่เหมือนกัน',
  cause:'เดิมนับแค่ 10 ฟุตสุดท้าย จึงให้นับ 30 ฟุต พบว่ามากกว่า 700 ครั้ง สรุปว่าดินแข็งจริง\nBlow count ใน 30 ฟุต: ปกติ 300–350 ครั้ง · งานนี้มากกว่า 700 ครั้ง',
  action:'เพิ่ม strength คอนกรีต',result:'หายเฟล (จากความจำ ไม่ได้บันทึกตัวเลข)',lesson:'ทุกงานต้องนับ 30 ฟุตตอนเริ่มงาน เพื่อรู้สภาพดินจริงและลดการเฟล'},
 {seq:3,category:G.eq,title:'เปลี่ยนมือวิน เสาก็ไม่เฟลอีกเลย',customer:'เอทติไนน์',site:'ถ.พรานนก-พุทธมณฑล',status:'ปิดเคสแล้ว',
  problem:'เสาเฟลเยอะผิดปกติ',cause:'งานนี้มีปั้นจั่น 2 ตัว เฟลเยอะที่ปั้นจั่นตัวเดียว',
  action:'ลองแล้ว: เพิ่ม strength คอนกรีต แต่ยังเฟล\nแก้ไข: เปลี่ยนชุดทำงาน เอามือวินที่เก่งมาคุมจุดที่เฟลเยอะ',
  result:'เสาไม่เฟลอีกเลย\n(งานเดียวกัน ปั้นจั่น 2 ตัว ผลต่างกัน: ตัวหนึ่งปกติ อีกตัวเฟลเยอะ)',lesson:'พิจารณา เสาเข็ม ดิน และทีมตอกด้วย'},
 {seq:4,category:G.eq,title:'ตัวส่งเสาหัวเรียบทำให้แรงกดเยื้องศูนย์',customer:'ไทเพลส',site:'พระราม 2',period:'ส.ค. 69',case_date:'2026-08-01',spec:'I26 ยาว 25 ม. 2 ท่อนต่อเชื่อม',status:'ปิดเคสแล้ว',
  problem:'เสาเฟล 3 ต้น ขณะกดส่งหัวเสาลงใต้ดิน 0.40–2.25 ม. ที่แรงกดประมาณ 190 bar ได้ยินเสียงดังคล้ายเสาระเบิด',
  cause:'เสายังไม่ถึง blow ต้องใช้แท่งเหล็กส่งต่อ แต่แท่งเป็นหัวเรียบ ไม่มีปลอกครอบหัวเสา จึงอาจไม่ตรงแนวกับเสา',
  action:'เปลี่ยนเป็นตัวส่งแบบมีปลอกครอบ',result:'ไม่มีแจ้งเฟลอีก',images:['image-7-1.jpg','image-7-2.jpg']},
 {seq:5,category:G.eq,title:'Blow count ผ่าน แต่เสายังไม่ถึงดินแข็ง',customer:'โครงการที่ราชบุรี',spec:'เสาสี่เหลี่ยม ยาว 10 ม.',status:'ปิดเคสแล้ว',
  problem:'Dynamic test แล้วรับน้ำหนักไม่ได้ ทั้งที่ blow count report ผ่าน',
  cause:'วิเคราะห์: ผล dynamic test มีค่า end bearing ต่ำมาก แปลว่าเสายังไม่ถึงชั้นดินแข็ง\nสาเหตุ: หัวเสาเสมอผิวดินแล้วยังไม่ถึงดินแข็ง ต้องใช้ตัวส่งเสา แต่ตอกต่อไม่ลง',
  action:'เปลี่ยนปั้นจั่นและตัวส่งเสา ไปตอกใหม่ทั้งโครงการ',result:'ตอกลงได้อีก 1–2 ม. และ dynamic test ผ่าน\n(ครั้งแรก: end bearing ต่ำ · ตอกใหม่: ทดสอบผ่าน)'},
 {seq:6,category:G.joint,title:'เสายาวแต่หน้าตัดเล็ก เสี่ยงเอียง',customer:'ฟัลครัม',period:'พ.ย. 69',case_date:'2026-11-01',spec:'S26 ยาว 36 ม. ต่อ 3 ท่อน',status:'เฝ้าระวัง',
  problem:'ตอกไปเกิน 100 ต้น เจอเสาเอียงมากกว่า 1:100 จำนวน 10 ต้น',
  cause:'สาเหตุ: คาดว่าต่อเสาไม่ตรงแนว เพราะจุดต่อมีเอียง\nปัจจัยเสริม: ดินลึก ต้องต่อหลายท่อน รอยต่อเยอะ และหน้าตัดเล็กเมื่อเทียบกับความยาว (ความยาวเทียบหน้าตัด 138 เท่า)',
  lesson:'เสายาวขนาดนี้ ควรเลือกเสาใหญ่ขึ้น หรือแจ้งลูกค้าให้รับความเสี่ยงเรื่องเอียงแต่แรก'},
 {seq:7,category:G.joint,title:'รอยเชื่อมใกล้ผิวดิน ทำให้ seismic test ไม่ผ่าน',customer:'Q House',spec:'I22 สั่งยาว 21 ม. (10+11)',status:'ปิดเคสแล้ว',
  problem:'Seismic test ไม่ผ่าน 0.8 หลายต้น แม้ dynamic test ผ่าน',
  cause:'เฟสหนึ่งตอกได้ 14 ม. รอยเชื่อมจึงลึกแค่ 4 ม. ลูกค้าไม่เปลี่ยนความยาว เพราะไม่อยากแก้ PO จากส่วนกลาง',
  action:'ตอกแซมใหม่ 7+7 ตามมาตรฐานของลูกค้า',
  result:'ทดสอบผ่านหมด เสียไป 1 แสนกว่าบาท\n\nความลึกรอยเชื่อม เมื่อตอกได้ 14 ม.:\n• ล่าง 10 + บน 11 → รอยเชื่อมลึก 4 ม. ไม่ผ่านหลายต้น\n• ล่าง 7 + บน 7 → 7 ม. ผ่านหมด\n• ล่าง 8 + บน 13 → 6 ม. น่าทดลอง',
  lesson:'รอยเชื่อมใกล้ผิวดิน อาจ seismic test ไม่ผ่าน น่าทดลองท่อนล่าง 8 + ท่อนบน 13'},
 {seq:8,category:G.special,title:'ท่อนเสริมเหล็กถูกตอกลงไปอยู่ด้านล่าง',customer:'บจก.ก่ออิฐ',spec:'ไมโครไพล์ I22 เสริมเหล็ก 4-DB12 ยาว 1.5 ม.',status:'ปิดเคสแล้ว',
  problem:'ท่อนเสริมเหล็กถูกตอกลงด้านล่าง ไม่ได้อยู่ท่อนบนสุด\n(ตามแบบ: ท่อนเสริมเหล็กอยู่บนสุด · ตอกจริง: อยู่ล่าง)',
  cause:'โฟร์แมนลืมดูว่ามีการเสริมเหล็ก',action:'ลูกค้าเจาะเสียบเหล็ก บริษัทรับผิดชอบค่าใช้จ่าย',lesson:'ไมโครไพล์มีการเสริมเหล็กได้'},
 {seq:9,category:G.special,title:'ลวดสองปีกไม่เท่ากัน ตอกสลับด้านแล้วรับโมเมนต์น้อยลง',customer:'กิตินันท์แลนด์',spec:'I26 ยาว 12 ม. · กำแพงกันดิน · PC wire 5+12 เส้น',status:'ปิดเคสแล้ว',
  problem:'เสาเขื่อนตอกถูกต้อง แต่เสาสมอรั้งตอกสลับด้าน ทำให้รับโมเมนต์น้อยลง\n(ตามแบบ vs เสาสมอรั้ง: สลับด้าน)',
  cause:'โฟร์แมนไม่ได้ตรวจสอบว่าลวดไม่เท่ากัน ฝ่ายขายไม่ได้ย้ำเตือน เพราะไม่ใช่เคสปกติ',
  action:'ลดราคาค่าเสริมลวด และคำนวณโมเมนต์ใหม่ ลูกค้ายอมรับ',result:'คำนวณแล้ว โมเมนต์ที่เหลือยังเพียงพอ',lesson:'ต้องดูแบบ และกำชับ'},
 {seq:10,category:G.report,title:'เสาผ่าน 50 ตัน แต่หน้าสรุปรายงานไม่ตรงความลึกจริง',customer:'Haus King โดย บจก.พีสพลัส',period:'ธ.ค. 69',case_date:'2026-12-01',spec:'S35 · jack-in pile',status:'กำลังแก้ไข',
  problem:'ใช้เสา 28 ม. กดลงได้ 23 ม. โผล่ 5 ม. แต่หน้าสรุปรายงานระบุ 10+7+11 = 28 ม.',
  cause:'ตามตาราง 50 ตันอยู่ที่ประมาณ 26 ม. แต่ dynamic test ที่ 23 ม. ได้ 130.6 ตัน ÷ 2.5 = 52.2 ตัน ผ่าน (มากกว่า 50 ตันที่ลูกค้าต้องการ)\n\nS35 ตามตาราง: ลึก 23 ม. รับได้ 35.89 ตัน · ลึก 26 ม. รับได้ 49.73 ตัน\nภาคผนวก CAPWAP คำนวณที่ความลึก 22.6 ม. แต่หน้าสรุประบุแค่ความยาว 10+7+11 ม.',
  result:'สถานะ: ลูกค้าต้องการให้ทดสอบใหม่กับเสาที่ 22–23 ม. เพื่อให้รายงานตรงกับความลึกจริง',
  lesson:'Report ควรตรงจริง ไว้เป็นหลักฐานว่าไม่ได้ลดความยาวตอกเองโดยพลการ',
  source:'รายงานเจาะสำรวจดิน Structure Test Engineering (6 พ.ย. 69) หน้า C-1, C-2 และ E-1 · รายงาน Dynamic Load Test, Soil Test (Thailand) ทดสอบ 11 ธ.ค. 69',
  images:['image-14-1.png','image-14-2.png','image-15-1.png','image-15-2.png','image-15-3.png']},
];
(async()=>{
  // 1) ตรวจคอลัมน์ใหม่ + ชื่อที่มีอยู่แล้ว
  for(const c of ['seq','period','spec','result','source']){const r=await fetch(BASE+'/rest/v1/case_studies?select='+c+'&limit=1',{headers:H});if(!r.ok){console.error('ยังไม่มีคอลัมน์',c,'— รัน supabase-case-studies.sql ก่อน');process.exit(2);}}
  const ex=await (await fetch(BASE+'/rest/v1/case_studies?select=title',{headers:H})).json();
  const have=new Set(ex.map(x=>x.title));
  let ok=0,skip=0;
  for(const c of CASES){
    if(have.has(c.title)){console.log('ข้าม (มีอยู่แล้ว):',c.title);skip++;continue;}
    const urls=[],caps={};
    for(const f of (c.images||[])){
      const buf=fs.readFileSync(path.join(MEDIA,f));const p='casestudy/v3-'+f;
      const up=await fetch(BASE+'/storage/v1/object/quality-images/'+p,{method:'POST',headers:{...H,'content-type':f.endsWith('.png')?'image/png':'image/jpeg','x-upsert':'true','cache-control':'31536000'},body:buf});
      if(!up.ok){console.error('อัปโหลดรูปไม่สำเร็จ',f,up.status,await up.text());process.exit(3);}
      const u=BASE+'/storage/v1/object/public/quality-images/'+p;urls.push(u);caps[u]=IMG[f];
    }
    const row={...c,images:urls,captions:caps,created_by:BY,whys:[],prevention:[],timeline:[],damage_amount:null};
    const r=await fetch(BASE+'/rest/v1/case_studies',{method:'POST',headers:{...H,'content-type':'application/json',Prefer:'return=minimal'},body:JSON.stringify(row)});
    if(!r.ok){console.error('บันทึกไม่ได้',c.title,r.status,await r.text());process.exit(4);}
    console.log('ลงแล้ว: เคส',c.seq,c.title,'(รูป',urls.length,')');ok++;
  }
  console.log('เสร็จ: ลงใหม่',ok,'· ข้าม',skip);
})();
