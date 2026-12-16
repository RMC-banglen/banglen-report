// แปลง JSX ล่วงหน้า: index.src.html (ต้นฉบับที่แก้ไข) -> index.html (ไฟล์ที่เว็บใช้จริง)
// วิธีใช้:  node tools/build/build.cjs      (ทำอัตโนมัติทุกครั้งก่อน commit — ห้ามแก้ index.html ตรงๆ)
// ผลลัพธ์: ไม่ต้องใช้ Babel ในเบราว์เซอร์อีก (เดิมต้องแปลงโค้ด 1.4MB ทุกครั้งที่เปิดหน้า จนหน้าค้าง)
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..','..');
const babel=require('@babel/core');
const src=fs.readFileSync(path.join(root,'index.src.html'),'utf8');
let n=0,inBytes=0,outBytes=0;
let out=src.replace(/<script type="text\/babel"[^>]*>([\s\S]*?)<\/script>/g,(m,code)=>{
  const r=babel.transformSync(code,{
    filename:'app'+(++n)+'.jsx',
    babelrc:false,configFile:false,sourceType:'script',compact:true,comments:false,
    presets:[[require.resolve('@babel/preset-react')],[require.resolve('@babel/preset-env'),{
      // มือถือ/เครื่องรุ่นเก่าที่ยังต้องรองรับ (ไม่แปลงเป็น ES5 ทั้งหมดเหมือน Babel ในเบราว์เซอร์เดิม → เล็กและเร็วกว่า)
      targets:{chrome:'70',safari:'12',ios:'12',edge:'79',firefox:'68'},
      bugfixes:true,modules:false}]],
  });
  inBytes+=code.length;
  // กันข้อความ </script ที่ฝังอยู่ในสตริง ทำให้แท็กปิดก่อนเวลา
  const js=r.code.replace(/<\/script/gi,'<\\/script');
  outBytes+=js.length;
  return '<script>'+js+'</script>';
});
// ตัด Babel ในเบราว์เซอร์ออก (ไม่ต้องใช้แล้ว) และใช้ React แบบ production (เร็วกว่า)
const before=out;
out=out.replace(/<script src="https:\/\/unpkg\.com\/@babel\/standalone[^>]*><\/script>\r?\n?/,'');
if(out===before)throw new Error('ไม่เจอแท็ก babel standalone');
const swap=(a,b)=>{if(!out.includes(a))throw new Error('ไม่เจอ '+a.slice(0,50));out=out.replace(a,b);};
out=out.replace(/<script src="https:\/\/unpkg\.com\/react@18\.3\.1\/umd\/react\.development\.js"[^>]*><\/script>/,
 '<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js" integrity="sha384-DGyLxAyjq0f9SPpVevD6IgztCFlnMF6oW/XQGmfe+IsZ8TqEiDrcHkMLKI6fiB/Z" crossorigin="anonymous"></script>');
out=out.replace(/<script src="https:\/\/unpkg\.com\/react-dom@18\.3\.1\/umd\/react-dom\.development\.js"[^>]*><\/script>/,
 '<script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js" integrity="sha384-gTGxhz21lVGYNMcdJOyq01Edg0jhn/c22nsx0kyqP0TxaV5WVdsSH1fSDUf5YJj1" crossorigin="anonymous"></script>');
if(out.includes('react.development')||out.includes('react-dom.development'))throw new Error('React dev ยังเหลือ');
out=out.replace('<!DOCTYPE html>','<!DOCTYPE html>\n<!-- ไฟล์นี้สร้างอัตโนมัติจาก index.src.html ด้วย tools/build/build.cjs — อย่าแก้ตรงนี้ -->');
fs.writeFileSync(path.join(root,'index.html'),out);
console.log('built: blocks',n,'| jsx',(inBytes/1024).toFixed(0)+'KB -> js',(outBytes/1024).toFixed(0)+'KB | index.html',(out.length/1024).toFixed(0)+'KB');
