import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const BASE=Deno.env.get("SUPABASE_URL")||"";
const KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||"";
const ORIGIN="https://sagsdieuhanh-gif.github.io/SAGSCXR-RNS";
const PUBLIC=Deno.env.get("SUPABASE_ANON_KEY")||JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default||"";
const HEAD={"Access-Control-Allow-Origin":"https://sagsdieuhanh-gif.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info,x-supabase-api-version","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"};
const answer=(x:any,status=200)=>new Response(JSON.stringify(x),{status,headers:{...HEAD,"Content-Type":"application/json","Cache-Control":"no-store"}});
const fail=(error:string,status=400)=>answer({error},status);
const validId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=async s=>{const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");};
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:HEAD});
 if(req.method!=="POST")return fail("METHOD_NOT_ALLOWED",405);
 if(!BASE||!KEY||!PUBLIC)return fail("SERVER_UNAVAILABLE",503);
 const bearer=(req.headers.get("authorization")||"").match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!bearer)return fail("LOGIN_REQUIRED",401);
 const db=createClient(BASE,KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 try{
  const {data:identity,error:authenticationError}=await db.auth.getUser(bearer);
  if(authenticationError||!identity?.user?.id)return fail("LOGIN_REQUIRED",401);
  const user=identity.user,body=await req.json().catch(()=>null);
  if(!body||typeof body.action!=="string")return fail("INVALID_REQUEST");
  const flagged=user.app_metadata?.rns_must_change_password===true;
  if(body.action==="status")return answer({must_change_password:flagged});
  if(body.action==="change"){
   if(!flagged)return fail("NO_RESET_PENDING",409);
   const password=String(body.password||"");
   if(password.length<8||password.length>128||password==="123456")return fail("WEAK_NEW_PASSWORD");
   if(password!==body.password_confirm)return fail("PASSWORDS_DO_NOT_MATCH");
   if(user.app_metadata?.rns_temp_password_sha256&&await sha(password)===user.app_metadata.rns_temp_password_sha256)return fail("SAME_AS_TEMP_PASSWORD");
   const updated={...(user.app_metadata||{}),rns_must_change_password:false};
   delete updated.rns_temp_password_sha256;
   const {error:changeError}=await db.auth.admin.updateUserById(user.id,{password,app_metadata:updated});
   if(changeError)return fail("CHANGE_FAILED",400);
   const {error:auditError}=await db.from("sags_rns_credential_events")
     .insert({target_user_id:user.id,admin_user_id:null,event_type:"password_changed_after_reset"});
   if(auditError)console.error("Password audit:",auditError.message);
   return answer({success:true,must_change_password:false});
  }
  if(body.action==="reset"||body.action==="temp_reset"||body.action==="email_reset"){
   if(flagged)return fail("CHANGE_YOUR_PASSWORD_FIRST",403);
   const {data:member,error:memberError}=await db.from("sags_docs_members").select("role,active").eq("user_id",user.id).maybeSingle();
   if(memberError||member?.active!==true||member?.role!=="admin")return fail("ADMIN_ONLY",403);
   const id=String(body.user_id||"");
   if(!validId.test(id)||id===user.id)return fail("INVALID_TARGET",403);
   if(body.confirm!==true)return fail("CONFIRMATION_REQUIRED");
   const {data:target,error:targetError}=await db.auth.admin.getUserById(id);
   if(targetError||!target?.user)return fail("USER_NOT_FOUND",404);
   const recipient=target.user;
   if(!recipient.email_confirmed_at)return fail("EMAIL_NOT_VERIFIED",409);
   const {data:targetMember,error:targetMemberError}=await db.from("sags_docs_members")
     .select("role,active").eq("user_id",id).maybeSingle();
   if(targetMemberError||targetMember?.role!=="viewer")return fail("VIEWER_ONLY",403);
   if(targetMember.active!==true)return fail("ACCOUNT_INACTIVE",409);
   if(body.action==="email_reset"){
     const recovery=await fetch(BASE+"/auth/v1/recover?redirect_to="+encodeURIComponent(ORIGIN+"/secure.html"),{
       method:"POST",headers:{"apikey":PUBLIC,"Content-Type":"application/json"},
       body:JSON.stringify({email:recipient.email})
     });
     if(!recovery.ok){
       const details=await recovery.json().catch(()=>({}));
       console.error("Password recovery send failed:",recovery.status,details.error_code||details.code||"");
       return fail(recovery.status===429?"EMAIL_RATE_LIMIT":"EMAIL_SEND_FAILED",recovery.status===429?429:502);
     }
     const {error:mailAudit}=await db.from("sags_rns_credential_events")
      .insert({target_user_id:id,admin_user_id:user.id,event_type:"admin_sent_password_recovery"});
     if(mailAudit)console.error("Password recovery audit:",mailAudit.message);
     return answer({success:true,user_id:id,method:"email",recipient_email:recipient.email});
   }
   const chars="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#";
   const rand=crypto.getRandomValues(new Uint8Array(18));
   const password=body.action==="reset"?"123456":Array.from(rand,v=>chars[v%chars.length]).join("");
   const newMeta={...(recipient.app_metadata||{}),rns_must_change_password:true,rns_temp_password_sha256:await sha(password)};
   const {error:resetError}=await db.auth.admin.updateUserById(id,{password,app_metadata:newMeta});
   if(resetError)return fail("RESET_FAILED",400);
   const {error:logError}=await db.from("sags_rns_credential_events")
      .insert({target_user_id:id,admin_user_id:user.id,event_type:"admin_reset_password"});
   if(logError)console.error("Password reset audit:",logError.message);
   return answer({success:true,user_id:id,method:"temporary",temporary_password:password,must_change_password:true});
  }
  return fail("UNKNOWN_ACTION");
 }catch(e){console.error("RNS PASSWORD API:",e instanceof Error?e.message:String(e));return fail("SERVER_ERROR",500);}
});