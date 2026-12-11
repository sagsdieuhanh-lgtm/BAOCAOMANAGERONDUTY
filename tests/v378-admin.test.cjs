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

const vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const stripped=stripTypeScriptTypes(edge.replace(/^import .*;\s*$/gm,''),{mode:'transform'});
const uid='11111111-1111-4111-8111-111111111111',tid='22222222-2222-4222-8222-222222222222';
async function simulate(opts={}){
 const calls=[];let handler;
 const requester={id:uid,app_metadata:{}},target={id:tid,email:'fixture@example.invalid',deleted_at:opts.deleted?'2026-01-01':null};
 const client={auth:{getUser:async()=>({data:{user:requester}}),admin:{getUserById:async()=>({data:{user:target}}),deleteUser:async(id,soft)=>{calls.push(['delete',id,soft]);return {error:opts.deleteFail?{}:null}}}},from(table){
  let id,updating=false;const q={select(){if(updating)return Promise.resolve({data:opts.disableFail?[]:[{user_id:id}],error:null});return q},eq(_,v){id=v;return q},neq(){return q},update(p){updating=true;calls.push(['disable',table,p.active]);return q},maybeSingle:async()=>({data:id===uid?(table==='ops_members'?{unit:opts.nonAdmin?'DH':'ADMIN',active:true}:{role:opts.singleAdmin?'viewer':'admin',active:true}):(table==='ops_members'?{unit:opts.protected?'ADMIN':'DH',active:true}:{role:'viewer',active:true}),error:null})};return q}};
 const context={Deno:{env:{get:()=> 'fixture'},serve:f=>handler=f},createClient:()=>client,Response,Headers,Request,console:{info(){},error(){}},JSON,Set,Map,Promise,crypto,TextEncoder};
 vm.runInNewContext(stripped,context);
 const body={action:'delete_account',user_id:opts.self?uid:tid,confirm:true,preserve_history:!opts.legacy,confirm_email:opts.badEmail?'wrong@example.invalid':target.email};
 const res=await handler(new Request('https://fixture.invalid',{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify(body)}));
 return {status:res.status,body:await res.json(),calls}
}
(async()=>{for(const flag of ['nonAdmin','singleAdmin','protected','self','badEmail','deleted','disableFail','legacy']){const r=await simulate({[flag]:true});assert.notEqual(r.status,200,flag);assert.ok(!r.calls.some(x=>x[0]==='delete'),flag)}
 const ok=await simulate();assert.equal(ok.status,200);assert.equal(ok.body.deleted,true);assert.deepEqual(ok.calls.map(x=>Array.from(x)),[['disable','ops_members',false],['disable','sags_docs_members',false],['delete',tid,true]]);
 const fail=await simulate({deleteFail:true});assert.equal(fail.status,409);assert.equal(fail.body.success,false);console.log('PASS simulated Auth deletion, dual roles, confirmation, protected targets and partial failure');
})().catch(e=>{console.error(e);process.exitCode=1});
