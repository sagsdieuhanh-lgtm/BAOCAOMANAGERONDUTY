const BASE=Deno.env.get("SUPABASE_URL")||"";
const PUBLIC=Deno.env.get("SUPABASE_ANON_KEY")||JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";
const SECRET=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||"";
const ORIGIN="https://sagsdieuhanh-gif.github.io";
const CORS={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type","Vary":"Origin"};
const send=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...CORS}});
const error=(message,status=400)=>send({error:message},status);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const escape=x=>encodeURIComponent(String(x));
async function json(r){const t=await r.text();try{return JSON.parse(t)}catch{return {message:t.slice(0,300)}}}
function headers(prefer=""){const h={apikey:SECRET,"Content-Type":"application/json",...(SECRET.startsWith("eyJ")?{Authorization:"Bearer "+SECRET}:{})};if(prefer)h.Prefer=prefer;return h;}
async function db(table,query="",method="GET",payload,prefer="return=representation"){
 const req=await fetch(BASE+"/rest/v1/"+table+(query?"?"+query:""),{method,headers:headers(prefer),...(payload===undefined?{}:{body:JSON.stringify(payload)})});
 const data=await json(req);
 if(!req.ok)throw Error("database: "+(data.message||data.error||req.status));
 return data;
}
async function auth(req){
 const token=(req.headers.get("authorization")||"").match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!token)throw Error("LOGIN_REQUIRED");
 const r=await fetch(BASE+"/auth/v1/user",{headers:{apikey:PUBLIC,Authorization:"Bearer "+token}});
 const u=await json(r);if(!r.ok||!u?.id)throw Error("LOGIN_REQUIRED");
 if(u.app_metadata?.rns_must_change_password===true)throw Error("PASSWORD_CHANGE_REQUIRED");
 const membership=await db("sags_docs_members","select=role,active&user_id=eq."+escape(u.id)+"&limit=1");
 if(membership[0]?.active!==true)throw Error("MEMBERSHIP_INACTIVE");
 return {id:u.id,email:u.email||"",role:membership[0].role};
}
const admin=u=>{if(u.role!=="admin")throw Error("ADMIN_ONLY")};
async function allowedRecipients(){
 const rows=await db("rpc/sags_rns_active_viewers","","POST",{});
 return rows.map(u=>({id:u.user_id,email:u.email,display_name:u.display_name||""}));
}
async function snapshot(campaignId,revision,parent){
 const doc=await db("sags_docs_documents","select=drive_file_id,title,drive_url,missing_from_source&drive_file_id=eq."+escape(parent)+"&limit=1");
 if(!doc.length||doc[0].missing_from_source)throw Error("DOCUMENT_NOT_FOUND");
 const attachments=await db("sags_docs_attachments",
  "select=id,title,drive_file_id,drive_url&parent_drive_file_id=eq."+escape(parent)+"&deleted_at=is.null&order=created_at.asc&limit=200");
 const files=[{
   campaign_id:campaignId,revision,file_key:"D:"+doc[0].drive_file_id,
   title:doc[0].title,drive_url:doc[0].drive_url,kind:"document",drive_file_id:doc[0].drive_file_id
 }];
 for(const a of attachments)files.push({
  campaign_id:campaignId,revision,file_key:"A:"+a.id,
  title:a.title,drive_url:a.drive_url,kind:"attachment",drive_file_id:a.drive_file_id
 });
 return files;
}
async function list(u){
 const isAdmin=u.role==="admin";
 let campaigns=await db("sags_rns_campaigns",
  "select=id,parent_drive_file_id,title,due_at,created_at,revision,created_by,active&active=eq.true&order=created_at.desc&limit=200");
 if(!isAdmin){
  const mine=await db("sags_rns_targets","select=campaign_id&user_id=eq."+escape(u.id)+"&limit=500");
  const ids=new Set(mine.map(x=>x.campaign_id));campaigns=campaigns.filter(x=>ids.has(x.id));
 }
 if(!campaigns.length)return {campaigns:[],files:[],targets:[],opens:[],acks:[],members:isAdmin?await allowedRecipients():[]};
 const ids=campaigns.map(c=>c.id).join(",");
 const selector="campaign_id=in.("+ids+")";
 const [files,targets,opens,acks]=await Promise.all([
  db("sags_rns_campaign_files","select=campaign_id,revision,file_key,title,drive_url,kind&"+selector+"&limit=4000"),
  db("sags_rns_targets","select=campaign_id,user_id,assigned_at&"+selector+(isAdmin?"":"&user_id=eq."+escape(u.id))+"&limit=4000"),
  db("sags_rns_open_events","select=campaign_id,user_id,revision,file_key,opened_at&"+selector+(isAdmin?"":"&user_id=eq."+escape(u.id))+"&limit=10000"),
  db("sags_rns_acknowledgments","select=campaign_id,user_id,revision,confirmed_at&"+selector+(isAdmin?"":"&user_id=eq."+escape(u.id))+"&limit=5000")
 ]);
 return {campaigns,files,targets,opens,acks,members:isAdmin?await allowedRecipients():[]};
}
async function create(u,input){
 admin(u);
 const parent=String(input.parent_drive_file_id||"");
 if(!/^[a-zA-Z0-9_-]{10,200}$/.test(parent))throw Error("INVALID_DOCUMENT");
 const name=String(input.title||"").trim();
 if(!name||name.length>250)throw Error("INVALID_TITLE");
 let due=null;
 if(input.due_at){
  const time=Date.parse(input.due_at);
  if(!Number.isFinite(time)||time<Date.now())throw Error("INVALID_DUE_DATE");
  due=new Date(time).toISOString();
 }
 const all=await allowedRecipients();
 const selection=new Set(Array.isArray(input.user_ids)?input.user_ids.map(String):[]);
 const recipients=input.all_viewers===true?all:all.filter(x=>selection.has(x.id));
 if(!recipients.length)throw Error("NO_RECIPIENTS");
 if(recipients.length>500)throw Error("TOO_MANY_RECIPIENTS");
 let campaign=null;
 try{
  const records=await db("sags_rns_campaigns","select=id","POST",{
   parent_drive_file_id:parent,title:name,due_at:due,created_by:u.id,active:false,revision:1
  });
  campaign=records[0]?.id;if(!campaign)throw Error("CAMPAIGN_CREATION_FAILED");
  const files=await snapshot(campaign,1,parent);
  await db("sags_rns_campaign_files","","POST",files);
  await db("sags_rns_targets","","POST",recipients.map(x=>({campaign_id:campaign,user_id:x.id})));
  const final=await db("sags_rns_campaigns","id=eq."+campaign+"&select=id,active","PATCH",{active:true});
  if(final[0]?.active!==true)throw Error("CAMPAIGN_ACTIVATION_FAILED");
  return {created:true,campaign_id:campaign,recipients:recipients.length,files:files.length};
 }catch(e){
  if(campaign)await db("sags_rns_campaigns","id=eq."+campaign,"DELETE").catch(()=>{});
  throw e;
 }
}
async function revise(u,input){
 admin(u);
 const id=String(input.campaign_id||"");
 if(!uuid.test(id))throw Error("INVALID_CAMPAIGN");
 const rows=await db("sags_rns_campaigns","select=id,revision,parent_drive_file_id&active=eq.true&id=eq."+id+"&limit=1");
 const original=rows[0];if(!original)throw Error("CAMPAIGN_NOT_FOUND");
 const revision=original.revision+1;
 const files=await snapshot(id,revision,original.parent_drive_file_id);
 await db("sags_rns_campaign_files","","POST",files);
 const updated=await db("sags_rns_campaigns","id=eq."+id+"&revision=eq."+original.revision+"&select=id,revision","PATCH",{revision});
 if(!updated?.length){
   await db("sags_rns_campaign_files","campaign_id=eq."+id+"&revision=eq."+revision,"DELETE").catch(()=>{});
   throw Error("REVISION_CONFLICT");
 }
 return {revised:true,revision,files:files.length};
}
async function opened(u,input){
 const campaignId=String(input.campaign_id||"");
 const key=String(input.file_key||"");
 if(!uuid.test(campaignId)||!key||key.length>220)throw Error("INVALID_REQUEST");
 const [camp,targets]=await Promise.all([
  db("sags_rns_campaigns","select=id,revision&active=eq.true&id=eq."+campaignId+"&limit=1"),
  db("sags_rns_targets","select=campaign_id&campaign_id=eq."+campaignId+"&user_id=eq."+escape(u.id)+"&limit=1")
 ]);
 if(!camp[0]||!targets[0])throw Error("NOT_ASSIGNED");
 const revision=camp[0].revision;
 const files=await db("sags_rns_campaign_files",
  "select=file_key,drive_url&campaign_id=eq."+campaignId+"&revision=eq."+revision+"&file_key=eq."+escape(key)+"&limit=1");
 if(!files[0])throw Error("FILE_NOT_ASSIGNED");
 await db("sags_rns_open_events","on_conflict=campaign_id,user_id,revision,file_key",
  "POST",{campaign_id:campaignId,user_id:u.id,revision,file_key:key},"resolution=ignore-duplicates,return=minimal");
 return {opened:true,drive_url:files[0].drive_url,revision};
}
async function acknowledge(u,input){
 const id=String(input.campaign_id||""),revision=Number(input.revision);
 if(!uuid.test(id)||!Number.isSafeInteger(revision))throw Error("INVALID_REQUEST");
 if(input.confirmed!==true)throw Error("EXPLICIT_CONFIRMATION_REQUIRED");
 const r=await fetch(BASE+"/rest/v1/rpc/sags_rns_acknowledge",{
  method:"POST",headers:headers(),
  body:JSON.stringify({p_campaign_id:id,p_user_id:u.id,p_revision:revision,p_confirm:true})
 });
 const data=await json(r);
 if(!r.ok)throw Error(String(data.message||"ACK_FAILED"));
 return data;
}
async function archive(u,input){
 admin(u);
 const id=String(input.campaign_id||"");if(!uuid.test(id))throw Error("INVALID_CAMPAIGN");
 const x=await db("sags_rns_campaigns","id=eq."+id+"&active=eq.true&select=id","PATCH",{active:false});
 if(!x.length)throw Error("CAMPAIGN_NOT_FOUND");
 return {archived:true};
}

// Two official application origins, no wildcard and no credential exposure.
function withManagerCors(handler:(req:Request)=>Response|Promise<Response>){
 const origins=new Set(["https://sagsdieuhanh-gif.github.io","https://sagsdieuhanh-lgtm.github.io"]);
 return async(req:Request)=>{
  const origin=req.headers.get("Origin");
  if(origin&&!origins.has(origin))return new Response("Origin not allowed",{status:403,headers:{"Vary":"Origin"}});
  const response=await handler(req);
  const headers=new Headers(response.headers);
  if(origin&&origins.has(origin))headers.set("Access-Control-Allow-Origin",origin);
  headers.set("Vary","Origin");
  const allowed=new Set((headers.get("Access-Control-Allow-Headers")||"authorization,apikey,content-type").split(",").map(s=>s.trim().toLowerCase()));
  for(const h of ["x-client-info","x-supabase-api-version"])allowed.add(h);
  headers.set("Access-Control-Allow-Headers",Array.from(allowed).join(","));
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
 };
}

Deno.serve(withManagerCors(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:CORS});
 if(req.method!=="POST")return error("METHOD_NOT_ALLOWED",405);
 if(!BASE||!PUBLIC||!SECRET)return error("SERVER_NOT_CONFIGURED",503);
 try{
  const u=await auth(req),input=await req.json().catch(()=>({}));
  if(!input||typeof input.action!=="string")return error("INVALID_ACTION",400);
  if(input.action==="list")return send(await list(u));
  if(input.action==="members"){admin(u);return send({members:await allowedRecipients()});}
  if(input.action==="create")return send(await create(u,input));
  if(input.action==="revise")return send(await revise(u,input));
  if(input.action==="open")return send(await opened(u,input));
  if(input.action==="ack")return send(await acknowledge(u,input));
  if(input.action==="archive")return send(await archive(u,input));
  return error("UNKNOWN_ACTION",400);
 }catch(e){
  const message=e instanceof Error?e.message:String(e);
  const status=message==="LOGIN_REQUIRED"?401:message==="MEMBERSHIP_INACTIVE"||message==="ADMIN_ONLY"||message==="NOT_ASSIGNED"?403:message.startsWith("database:")?502:400;
  if(status===502)console.error("RNS READ & SIGN",message);
  return error(status===502?"DATABASE_ERROR":message,status);
 }
}));
