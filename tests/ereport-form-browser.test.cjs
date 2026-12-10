'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright-core');
const cmd=process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/opt/google/chrome/chrome'].find(x=>fs.existsSync(x));
const files=new Map();
const index='<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/ereport-form.css"><div id="erPilotHost"></div><script src="/ereport-form.js"></script>';
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(index)}
 const file=url.pathname.slice(1);if(!/^(ereport-form\.(js|css)|ereport\/registry\.json|ereport\/forms\/[a-z0-9.]+\/page-\d+\.png)$/.test(file)){res.writeHead(404);return res.end()}
 try{res.setHeader('Content-Type',file.endsWith('.png')?'image/png':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':'text/javascript');res.end(fs.readFileSync(file))}catch{res.writeHead(404);res.end()}});
(async()=>{await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
try{browser=await chromium.launch({executablePath:cmd,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
 const ctx=await browser.newContext({viewport}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('http://127.0.0.1:'+server.address().port);
 await p.evaluate(()=>{
 const flights=[{id:'1',arrival:'VJ100',departure:'VJ101',airline:'VJ',aircraft_type:'A321',aircraft_reg:'VN-A123',sta_min:600,std_min:630,bay:38},{id:'2',arrival:'VU100',departure:'VU101',airline:'VU',aircraft_type:'A321',aircraft_reg:'VN-A124',sta_min:650,std_min:680,bay:37}];
 const rows=[];const db={from(name){const q={select(){return this},eq(k,v){this[k]=v;return this},order(){return this},limit(){if(name==='ops_flights')return Promise.resolve({data:flights,error:null});return this},async maybeSingle(){return {data:rows.filter(r=>r.service_date===this.service_date&&r.flight_key===this.flight_key&&r.form_id===this.form_id).at(-1)||null,error:null}},insert(row){this.row=row;return this},async single(){rows.push(this.row);return {data:{...this.row,saved_at:new Date().toISOString()},error:null}}};return q}};
 window.testRows=rows;SagsEreportForm.mount(document.getElementById('erPilotHost'),{db,date:'2026-12-11',role:'ADMIN',userId:'qa'});
 });
 await p.locator('.er-flight').first().waitFor();assert.equal(await p.locator('.er-flight').count(),2);await p.locator('.er-flight').first().click();
 assert.equal(await p.getByRole('button',{name:'FSAGS 54',exact:true}).count(),0);assert.equal(await p.getByRole('button',{name:'FSAGS 94',exact:true}).count(),1);
 await p.getByRole('button',{name:'FSAGS 42.1',exact:true}).click();
 await p.locator('.er-sheet img').waitFor();await p.waitForFunction(()=>document.querySelector('.er-sheet img').naturalWidth>0);
 assert.ok(await p.locator('.er-sheet .er-field').count()>20);assert.ok(await p.locator('.er-field.er-locked').count()>0);
 const fld=p.locator('.er-field[aria-label="REGN"]').first();await fld.click();await p.locator('dialog input').fill('VN-A999');await p.getByRole('button',{name:'Xác nhận',exact:true}).click();
 await p.getByRole('button',{name:'LƯU NHÁP',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.er-status').textContent.includes('ĐÃ LƯU NHÁP'));
 assert.equal(await p.evaluate(()=>testRows[0].field_values.f421_regn),'VN-A999');
 await p.getByRole('button',{name:'Trang 2',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.er-sheet img').naturalWidth>0);assert.ok((await p.locator('.er-sheet img').getAttribute('src')).endsWith('page-02.png'));
 await p.getByRole('button',{name:'Trang 1',exact:true}).click();await p.getByRole('button',{name:'Tải lại bản đã lưu',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.er-status').textContent.includes('Đã tải bản nháp'));
 assert.equal(await p.locator('.er-field[aria-label="REGN"]').first().textContent(),'VN-A999');
 await p.locator('.er-flight').nth(1).click();assert.equal(await p.getByRole('button',{name:'FSAGS 54',exact:true}).count(),1);
 for(const name of ['FSAGS 42.3','FSAGS 55.1','FSAGS 54','FSAGS 94','FSAGS 208']){await p.getByRole('button',{name,exact:true}).click();await p.locator('.er-sheet img').waitFor();await p.waitForFunction(()=>document.querySelector('.er-sheet img').naturalWidth>0);assert.ok(await p.locator('.er-sheet .er-field').count()>10)}
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'No page horizontal overflow');assert.deepEqual(errs,[]);await ctx.close();
}console.log('PASS E-REPORT actual Chromium desktop/mobile, 6 templates, overlay editing, draft save/reopen and carrier filtering');
}finally{await browser?.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
