const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync('v371-ereport-forms.js','utf8'),sandbox);
const forms=sandbox.window.SagsEreportFormsV371;assert.equal(forms.length,6);assert.deepEqual(Array.from(forms,f=>f.id).sort(),['bbbt','fsags421','fsags423','fsags54','fsags551','tvj_gof_035']);
const expected={fsags421:163,fsags423:206,fsags551:162,fsags54:44,bbbt:47,tvj_gof_035:132};
for(const f of forms){assert.equal(f.fields.length,expected[f.id]);assert.equal(new Set(f.fields.map(x=>x.key)).size,f.fields.length);for(const p of f.pages){const b=fs.readFileSync(p.image);assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a')}}
const ws=fs.readFileSync('v300-workspace.js','utf8'),html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('v371-ereport.js','utf8');assert.match(ws,/if\(k==='ereport'\)return !!user\(\)&&\['DH','ADMIN'\]/);assert.match(html,/v371-ereport-forms\.js/);assert.match(js,/ops_manager_archive_now/);assert.match(js,/validArchive/);assert.match(js,/status:'DRAFT'/);assert.match(js,/showDirectoryPicker/);console.log('PASS 6 original form registries and images; Manager preview wiring');

const runtime={window:{SagsEreportFormsV371:forms}};vm.runInNewContext(js,runtime);const t=runtime.window.SagsEreportV371.test;
assert.equal(t.clock('935'),'09:35');assert.equal(t.clock('2359'),'23:59');assert.equal(t.clock('N/A'),'N/A');assert.throws(()=>t.clock('2460'));
const sample=t.derive('fsags421',{f421_sta:'23:50',f421_h5Start:'00:10',f421_b1ADL:'100',f421_b1CHD:'8',f421_b1INF:'2'});assert.equal(sample.f421_b1TOTAL,'110');assert.equal(sample.f421_arrDelayMins,'20');assert.equal(sample.f421_route2,'CXR');
assert.equal(t.checkMark({key:'FSAGS54_check_01'},'X'),'X');assert.equal(t.checkMark({key:'FSAGS54_check_01'},'NA'),'NA');assert.equal(t.checkMark({key:'FSAGS54_check_01'},'OK'),'√');
const g=t.numberGroups(forms.find(x=>x.id==='fsags423')).find(x=>x[0]==='KẾT SỔ LẦN 2');assert.deepEqual(Array.from(g[1],x=>x.key),['b2ADL','b2CHD','b2INF','b2TotalBags']);assert.equal(t.quickCalc('12','+','7'),'19');assert.equal(t.quickCalc('1','÷','0'),null);
console.log('PASS V3.72 time validation, totals/delay, checklist, quick groups');

const tvj=forms.find(f=>f.id==='tvj_gof_035'),tg=t.tvjGroups(tvj);assert.equal(tg.length,14);assert.equal(tg.flatMap(g=>g[1]).length,132);assert.equal(new Set(tg.flatMap(g=>g[1].map(d=>d.key))).size,132);
const flights=[{id:'a',arrival:'VZ123',departure:'VZ124',aircraft_reg:'HS-VKA',bay:51},{id:'b',arrival:'VJ222',departure:'VJ333',aircraft_reg:'VN-A555',bay:62}];assert.deepEqual(Array.from(t.filterFlights(flights,'vz 124'),x=>x.id),['a']);assert.deepEqual(Array.from(t.filterFlights(flights,'hs-vka'),x=>x.id),['a']);assert.deepEqual(Array.from(t.filterFlights(flights,'bãi 62'),x=>x.id),['b']);assert.equal(t.filterFlights(flights,'ZZZ').length,0);assert.equal(t.filterFlights(flights,'').length,2);
let tvjState={notocNo:true,notocYes:true};t.tvjExclusive(tvjState,'notocYes');assert.equal(tvjState.notocNo,undefined);assert.equal(t.checkMark({key:'damageFound'},'NIL'),'NIL');
console.log('PASS TVJ 132 fields, 14 groups and flight search');
