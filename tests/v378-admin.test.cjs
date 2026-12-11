'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const ws=fs.readFileSync('v300-workspace.js','utf8'),a=fs.readFileSync('rns-admin.js','utf8'),edge=fs.readFileSync('server/sagscxr-radar-register.ts','utf8');
assert.match(ws,/if\(k==='admin'\)return role\(\)==='ADMIN'/);
assert.match(ws,/mountControlCenter/);assert.match(a,/managerAdminStats/);assert.match(a,/managerAdminScope/);assert.match(a,/invoke\('audit'\)/);assert.match(a,/changed\.must_change_password!==false/);
assert.match(edge,/rns_must_change_password:false/);assert.match(edge,/body.action==="audit"/);assert.match(edge,/membership\?\.unit!=="ADMIN"/);
for(const name of ['sagscxr-rns-readsign','sagscxr-rns-attachments','sagscxr-rns-sync','sagscxr-radar-register']){const code=fs.readFileSync('server/'+name+'.ts','utf8');assert.ok(code.includes('https://sagsdieuhanh-lgtm.github.io'));assert.match(code,/origins\.has\(origin\)/);}
console.log('PASS centralized admin, protected audit and Manager CORS allowlist');
