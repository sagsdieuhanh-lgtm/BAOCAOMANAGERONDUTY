const BASE=Deno.env.get("SUPABASE_URL")||"";
const PUB=Deno.env.get("SUPABASE_ANON_KEY")||JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";
const SECRET=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||"";
const CLIENT=Deno.env.get("GOOGLE_OAUTH_CLIENT_ID")||"";
const CLIENT_SECRET=Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET")||"";
const WEB="https://sagsdieuhanh-gif.github.io/SAGSCXR-RNS";
const REDIRECT=BASE+"/functions/v1/sagscxr-rns-attachments";
const CORS={"Access-Control-Allow-Origin":"https://sagsdieuhanh-gif.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-upload-id,x-chunk-offset","Access-Control-Allow-Methods":"POST,GET,OPTIONS","Vary":"Origin"};
const encode=new TextEncoder();
const respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...CORS}});
const fail=(message,status=400)=>respond({error:message},status);
const b64=a=>btoa(String.fromCharCode(...a)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const from64=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const rand=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const hdr=()=>({apikey:SECRET,...(SECRET.startsWith("eyJ")?{Authorization:"Bearer "+SECRET}:{}) ,"Content-Type":"application/json"});
async function body(r){const t=await r.text();try{return JSON.parse(t)}catch{return {error:t.slice(0,400)}}}
async function rest(table,query="",method="GET",payload){
 const h={...hdr(),Prefer:method==="POST"?"return=representation":"return=representation"};
 const r=await fetch(BASE+"/rest/v1/"+table+(query?"?"+query:""),{method,headers:h,...(payload!==undefined?{body:JSON.stringify(payload)}:{})});
 const d=await body(r);
 if(!r.ok)throw Error("Supabase "+table+": "+String(d.message||d.error||r.status).slice(0,250));
 return d;
}
async function admin(req){
 const match=(req.headers.get("authorization")||"").match(/^Bearer\s+(\S+)$/i);
 if(!match)throw Error("NEED_LOGIN");
 const r=await fetch(BASE+"/auth/v1/user",{headers:{apikey:PUB,Authorization:"Bearer "+match[1]}});
 if(!r.ok)throw Error("NEED_LOGIN");const user=await body(r);
 if(!user.id)throw Error("NEED_LOGIN");
 if(user.app_metadata?.rns_must_change_password===true)throw Error("PASSWORD_CHANGE_REQUIRED");
 const m=await rest("sags_docs_members","select=role,active&user_id=eq."+encodeURIComponent(user.id)+"&limit=1");
 if(!m[0]?.active||m[0].role!=="admin")throw Error("NOT_ADMIN");
 return user;
}
async function document(id){
 if(!/^[A-Za-z0-9_-]{10,200}$/.test(id))throw Error("Mã văn bản không hợp lệ.");
 const rows=await rest("sags_docs_documents","select=drive_file_id&drive_file_id=eq."+encodeURIComponent(id)+"&limit=1");
 if(!rows.length)throw Error("Không tìm thấy văn bản RNS.");
}
async function cryptKey(){
 const raw=await crypto.subtle.digest("SHA-256",encode.encode("RNS-upload-refresh-token-v1/"+SECRET));
 return crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
}
async function seal(s){
 const nonce=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},await cryptKey(),encode.encode(s)));
 return {refresh_token_encrypted:b64(encrypted),token_nonce:b64(nonce)};
}
async function openToken(row){
 const raw=await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(row.token_nonce)},await cryptKey(),from64(row.refresh_token_encrypted));
 return new TextDecoder().decode(raw);
}
async function connection(){
 const r=await rest("sags_docs_google_credentials","select=owner_email,refresh_token_encrypted,token_nonce,folder_id&provider=eq.google_drive_upload&limit=1");
 return r[0]||null;
}
async function google(){
 const row=await connection();
 if(!row)throw Error("Chưa kết nối Google Drive. ADMIN cần bấm KẾT NỐI GOOGLE.");
 const ref=await openToken(row);
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:CLIENT,client_secret:CLIENT_SECRET,refresh_token:ref,grant_type:"refresh_token"})});
 const d=await body(r);
 if(!r.ok||!d.access_token)throw Error("Google OAuth hết hạn hoặc bị thu hồi. Hãy kết nối lại Gmail.");
 return {token:d.access_token,row,scope:d.scope||""};
}
const DRIVE_FILE="https://www.googleapis.com/auth/drive.file";
async function hasDrivePermission(token,scopeHint=""){
 let scopes=String(scopeHint||"");
 if(!scopes){
  const response=await fetch("https://oauth2.googleapis.com/tokeninfo?access_token="+encodeURIComponent(token));
  const data=await body(response);
  if(!response.ok)throw new Error("Không thể kiểm tra quyền OAuth hiện tại.");
  scopes=String(data.scope||"");
 }
 const granted=new Set(scopes.split(/\s+/).filter(Boolean));
 return granted.has(DRIVE_FILE)||granted.has("https://www.googleapis.com/auth/drive");
}
async function folder(token,row){
 if(row.folder_id)return row.folder_id;
 const r=await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({name:"SAGSCXR-RNS - TEP DINH KEM",mimeType:"application/vnd.google-apps.folder",description:"Tep dinh kem RNS. Luu tren My Drive cua tai khoan quan tri."})});
 const d=await body(r);if(!r.ok||!d.id)throw Error("Google Drive không tạo được thư mục đính kèm: "+String(d?.error?.message||r.status));
 await rest("sags_docs_google_credentials","provider=eq.google_drive_upload","PATCH",{folder_id:d.id,updated_at:new Date().toISOString()});
 return d.id;
}
async function googleCallback(req){
 const param=new URL(req.url).searchParams,code=param.get("code")||"",state=param.get("state")||"";
 if(!/^[a-zA-Z0-9_-]{30,80}$/.test(state))return fail("Trạng thái OAuth không hợp lệ.",400);
 const states=await rest("sags_docs_google_oauth_states","state=eq."+state+"&expires_at=gt."+encodeURIComponent(new Date().toISOString())+"&select=requested_by,verifier","DELETE");
 if(!states.length)return fail("Liên kết Google đã sử dụng hoặc hết hạn.",400);
 const back=new URL(WEB+"/secure.html");
 if(param.get("error")){back.searchParams.set("drive_error",param.get("error"));return Response.redirect(back.toString(),303);}
 if(!code)return fail("Thiếu mã xác thực Google.",400);
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:CLIENT,client_secret:CLIENT_SECRET,redirect_uri:REDIRECT,grant_type:"authorization_code",code_verifier:states[0].verifier})});
 const d=await body(r);
 if(!r.ok||!d.refresh_token||!d.access_token)return fail("Google chưa cấp quyền truy cập ngoại tuyến. Hãy kết nối và đồng ý lại.",400);
 const whoResponse=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:"Bearer "+d.access_token}});
 const who=await body(whoResponse);
 if(!whoResponse.ok||who.email_verified!==true||String(who.email||"").toLowerCase()!=="sagsdieuhanh@gmail.com")return fail("Chỉ Gmail quản trị sagsdieuhanh@gmail.com được liên kết.",403);
 if(!await hasDrivePermission(d.access_token,d.scope||"")){
  back.searchParams.set("drive_error","missing_drive_file_scope");
  return Response.redirect(back.toString(),303);
 }
 const encrypted=await seal(d.refresh_token);
 const existing=await connection();
 if(existing){
  await rest("sags_docs_google_credentials","provider=eq.google_drive_upload","PATCH",{owner_email:"sagsdieuhanh@gmail.com",...encrypted,folder_id:existing.folder_id||null,updated_at:new Date().toISOString()});
 }else{
  await rest("sags_docs_google_credentials","","POST",{provider:"google_drive_upload",owner_email:"sagsdieuhanh@gmail.com",...encrypted,folder_id:null,updated_at:new Date().toISOString()});
 }
 back.searchParams.set("drive_connected","1");return Response.redirect(back.toString(),303);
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
 if(!BASE||!SECRET||!PUB)return fail("Máy chủ chưa cấu hình Supabase.",503);
 try{
 if(req.method==="GET")return await googleCallback(req);
 if(req.method!=="POST")return fail("Method not allowed",405);
 const user=await admin(req);
 const action=new URL(req.url).searchParams.get("action");
 if(action==="status"){
  const row=await connection();
  let scope_valid=false,scope_verified=false,permission_problem="";
  if(row&&CLIENT&&CLIENT_SECRET){
   try{
    const authorization=await google();
    scope_valid=await hasDrivePermission(authorization.token,authorization.scope);
    scope_verified=true;
    if(!scope_valid)permission_problem="Google chưa cấp quyền drive.file. Cần cập nhật Data Access rồi kết nối lại.";
   }catch(e){permission_problem="Không xác minh được quyền Google. Hãy kết nối lại Gmail.";}
  }
  return respond({configured:!!CLIENT&&!!CLIENT_SECRET,connected:!!row&&scope_valid,scope_valid,scope_verified,permission_problem,owner_email:row?.owner_email||null,folder_id:row?.folder_id||null});
 }
 if(action==="connect"){
  if(!CLIENT||!CLIENT_SECRET)return fail("Cần thêm GOOGLE_OAUTH_CLIENT_ID và GOOGLE_OAUTH_CLIENT_SECRET trong Supabase Secrets.",503);
  const state=rand(),verifier=rand();
  const sha=await crypto.subtle.digest("SHA-256",encode.encode(verifier));
  await rest("sags_docs_google_oauth_states","","POST",{state,requested_by:user.id,verifier,expires_at:new Date(Date.now()+600000).toISOString()});
  const p=new URLSearchParams({client_id:CLIENT,redirect_uri:REDIRECT,response_type:"code",scope:"openid email https://www.googleapis.com/auth/drive.file",access_type:"offline",prompt:"consent",code_challenge:b64(new Uint8Array(sha)),code_challenge_method:"S256",state});
  return respond({url:"https://accounts.google.com/o/oauth2/v2/auth?"+p.toString()});
 }
 if(action==="delete_attachment"){
  const input=await req.json().catch(()=>({}));
  const attachmentId=String(input?.attachment_id||"");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attachmentId))
    return fail("Mã tệp đính kèm không hợp lệ.",400);
  const items=await rest("sags_docs_attachments",
    "select=id,drive_file_id,title,deleted_at&id=eq."+encodeURIComponent(attachmentId)+"&limit=1");
  const item=items[0];
  if(!item||item.deleted_at)return fail("Tệp đính kèm không tồn tại hoặc đã được xóa.",404);
  if(!/^[a-zA-Z0-9_-]{10,200}$/.test(item.drive_file_id))
    return fail("Mã file Google Drive không hợp lệ; dừng thao tác.",400);
  const auth=await google();
  if(!await hasDrivePermission(auth.token,auth.scope))
    return fail("Google chưa cấp quyền drive.file. Hãy kết nối lại Google trước khi xóa.",403);
  const target="https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(item.drive_file_id)+"?fields=id,trashed&supportsAllDrives=true";
  const result=await fetch(target,{method:"PATCH",
    headers:{Authorization:"Bearer "+auth.token,"Content-Type":"application/json"},
    body:JSON.stringify({trashed:true})});
  const googleResult=await body(result);
  if(!result.ok||googleResult.trashed!==true)
    return fail("Google Drive chưa chuyển tệp vào Thùng rác. Tệp vẫn được giữ trong RNS: "+String(googleResult?.error?.message||result.status),502);
  const updated=await rest("sags_docs_attachments",
    "id=eq."+encodeURIComponent(attachmentId)+"&deleted_at=is.null&select=id",
    "PATCH",{deleted_at:new Date().toISOString(),deleted_by:user.id});
  if(!updated?.length)
    return fail("Đã chuyển file vào Thùng rác Google Drive, nhưng chưa cập nhật được danh sách RNS. Hãy thử tải lại.",409);
  return respond({success:true,attachment_id:attachmentId,trashed_on_drive:true,removed_from_rns:true});
 }
 if(action==="init"){
  const input=await req.json(),parent=String(input.parent_drive_file_id||"");
  const name=String(input.name||"").replace(/[\\/\x00-\x1f]/g,"_").trim().slice(0,210);
  const type=String(input.mime_type||"application/octet-stream").slice(0,120);
  const size=Number(input.size_bytes);
  if(!/\.(pdf|doc|docx|xls|xlsx|png|jpe?g|webp)$/i.test(name))return fail("Chỉ cho phép PDF, Word, Excel hoặc hình ảnh JPG/PNG/WebP.",400);
  if(!Number.isInteger(size)||size<1||size>52428800)return fail("Tệp tối đa 50 MB.",400);
  await document(parent);
  const {token,row,scope}=await google();
  if(!await hasDrivePermission(token,scope))return fail("Token Google thiếu quyền drive.file. Hãy vào Google Auth Platform → Data Access, thêm drive.file, rồi bấm KẾT NỐI LẠI GOOGLE.",403);
  const folderId=await folder(token,row);
  const upload=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink",{
   method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","X-Upload-Content-Type":type,"X-Upload-Content-Length":String(size)},
   body:JSON.stringify({name,mimeType:type,parents:[folderId],description:"SAGSCXR-RNS attachment to "+parent})
  });
  const loc=upload.headers.get("Location");
  if(!upload.ok||!loc)return fail("Google Drive không cho bắt đầu upload: HTTP "+upload.status,502);
  const records=await rest("sags_docs_attachment_upload_sessions","select=id","POST",{parent_drive_file_id:parent,uploaded_by:user.id,title:name,mime_type:type,size_bytes:size,session_uri:loc});
  return respond({upload_id:records[0].id,chunk_bytes:524288});
 }
 if(action==="chunk"){
  const id=req.headers.get("x-upload-id")||"",offset=Number(req.headers.get("x-chunk-offset"));
  if(!/^[0-9a-f-]{36}$/i.test(id)||!Number.isSafeInteger(offset)||offset<0)return fail("Mã phiên upload không hợp lệ.",400);
  const rows=await rest("sags_docs_attachment_upload_sessions","select=*&id=eq."+id+"&uploaded_by=eq."+encodeURIComponent(user.id)+"&limit=1");
  const u=rows[0];if(!u)return fail("Không còn phiên upload.",404);
  if(Date.now()-new Date(u.created_at).getTime()>7200000)return fail("Phiên tải đã hết hạn. Chọn file lại.",410);
  if(u.next_offset!==offset)return fail("Sai vị trí dữ liệu upload.",409);
  const data=new Uint8Array(await req.arrayBuffer());
  if(!data.length||data.length>524288||offset+data.length>u.size_bytes)return fail("Chunk không hợp lệ.",400);
  if(offset+data.length!==u.size_bytes&&data.length%262144!==0)return fail("Chunk cần chia theo 256 KB.",400);
  const {token}=await google();
  const response=await fetch(u.session_uri,{method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Type":u.mime_type,"Content-Range":"bytes "+offset+"-"+(offset+data.length-1)+"/"+u.size_bytes},body:data});
  if(response.status===308){
   await rest("sags_docs_attachment_upload_sessions","id=eq."+id+"&next_offset=eq."+offset,"PATCH",{next_offset:offset+data.length});
   return respond({finished:false,uploaded_bytes:offset+data.length,total_bytes:u.size_bytes});
  }
  const result=await body(response);
  if(!response.ok||!result.id)return fail("Google Drive không nhận phần upload: "+String(result?.error?.message||response.status),502);
  const driveUrl=result.webViewLink||"https://drive.google.com/file/d/"+result.id+"/view";
  const attachments=await rest("sags_docs_attachments","select=id,title,drive_url,mime_type,size_bytes,created_at","POST",{
   parent_drive_file_id:u.parent_drive_file_id,drive_file_id:result.id,title:result.name||u.title,mime_type:result.mimeType||u.mime_type,size_bytes:u.size_bytes,drive_url:driveUrl,uploaded_by:user.id
  });
  await rest("sags_docs_attachment_upload_sessions","id=eq."+id,"DELETE");
  return respond({finished:true,uploaded_bytes:u.size_bytes,total_bytes:u.size_bytes,attachment:attachments[0]});
 }
 return fail("Unknown action",400);
 }catch(e){
  const msg=e instanceof Error?e.message:String(e);
  if(msg==="NEED_LOGIN")return fail("Vui lòng đăng nhập lại.",401);
  if(msg==="NOT_ADMIN")return fail("Chỉ ADMIN được tải file.",403);
  console.error("Attachment upload error",msg);
  return fail(msg.startsWith("Google")||msg.startsWith("Supabase")||msg.includes("không")?msg:"Máy chủ chưa xử lý được yêu cầu. Kiểm tra Edge Function Logs.",502);
 }
}));
