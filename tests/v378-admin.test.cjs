'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const ws=fs.readFileSync('v300-workspace.js','utf8'),a=fs.readFileSync('rns-admin.js','utf8'),edge=fs.readFileSync('server/sagscxr-radar-register.ts','utf8');
assert.match(ws,/if\(k==='admin'\)return role\(\)==='ADMIN'/);
assert.match(ws,/mountControlCenter/);assert.match(a,/managerAdminStats/);assert.match(a,/managerAdminScope/);assert.match(a,/invoke\('audit'\)/);assert.match(a,/changed\.must_change_password!==false/);
assert.match(edge,/rns_must_change_password:false/);assert.match(edge,/body.action==="audit"/);assert.match(edge,/membership\?\.unit!=="ADMIN"/);
for(const name of ['sagscxr-rns-readsign','sagscxr-rns-attachments','sagscxr-rns-sync','sagscxr-radar-register']){const code=fs.readFileSync('server/'+name+'.ts','utf8');assert.ok(code.includes('https://sagsdieuhanh-lgtm.github.io'));assert.match(code,/origins\.has\(origin\)/);}
console.log('PASS centralized admin, protected audit and Manager CORS allowlist');

assert.match(a,/id="sharedAccessDelete"/);assert.match(a,/deleteSharedAccount\(sharedTarget\)/);assert.match(edge,/deleteUser\(targetId,true\)/);assert.match(edge,/filter\(u=>!u.deleted_at\)/);assert.match(edge,/targetId===requester.id/);assert.match(edge,/PROTECTED_ADMIN/);assert.match(edge,/BOTH_ADMIN_ROLES_REQUIRED/);
assert.equal(edge,fs.readFileSync('supabase/functions/sagscxr-radar-register/index.ts','utf8'));
const del=edge.slice(edge.indexOf('if(body.action==="delete_account"){'),edge.indexOf('const managerActive=body.manager_active;'));
assert.ok(del.indexOf('from("ops_members").update({active:false})')<del.indexOf('deleteUser(targetId,true)'));
assert.ok(del.indexOf('from("sags_docs_members").update({active:false})')<del.indexOf('deleteUser(targetId,true)'));
assert.doesNotMatch(del,/\.delete\(|ACCOUNT_HAS_HISTORY/);console.log('PASS explicit shared deletion, preserved history, disabled membership before Auth deletion');
