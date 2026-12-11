"use strict";
const RNS=(()=>{
const API="https://ivixjhwghprfxdtaupxc.supabase.co";
const KEY="sb_publishable_St8XpAnKgrRm9ItpWmwQXQ_micQk6zm";
// Manager is the only session owner.
const root=document.getElementById("app");
const page=document.body.dataset.view||"library";
let session=null,user=null,member=null,lock=false;
const el=id=>document.getElementById(id);
const esc=x=>String(x??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const fmt=x=>x?new Date(x).toLocaleString("vi-VN",{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}):"Không có hạn";
const normal=x=>String(x||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();
const safeUrl=x=>{try{const y=new URL(x);return y.protocol==="https:"?y.href:"#";}catch{return "#";}};
const note=(text,kind="")=>'<div class="notice '+kind+'">'+esc(text)+'</div>';
const button=(text,cls="")=>'<button type="button" class="btn '+cls+'">'+esc(text)+'</button>';
function failMessage(err){return String(err?.message||err||"Có lỗi không xác định.");}
function clean(){session=null;user=null;member=null;}
function isAuthError(x,status){const v=String(x?.error_code||x?.code||x?.error||"").toLowerCase(),m=String(x?.msg||x?.message||"");return status===401&&/session|jwt|token|unauthorized|login/i.test(m+" "+v)||v==="session_not_found"||/session from session_id claim in jwt does not exist/i.test(m);}
async function refresh(){
 if(window.parent===window)throw Error("Mở READ & SIGN từ MANAGER ON DUTY.");
 const next=await window.parent.SagsManagerRnsSession();
 if(!next?.access_token||!next.userId)throw Error("Phiên đăng nhập không tồn tại.");
 if(user?.id&&user.id!==next.userId){clean();throw Error("Tài khoản đã thay đổi. Mở lại READ & SIGN.");}
 session=next;
}
async function request(path,{method="GET",body,headers={},needAuth=true}={}){
 if(needAuth)await refresh();
 const h={apikey:KEY,...headers};
 if(body!==undefined&&!(body instanceof Uint8Array)&&!(body instanceof ArrayBuffer))h["Content-Type"]="application/json";
 if(needAuth)h.Authorization="Bearer "+session.access_token;
 const r=await fetch(API+path,{method,headers:h,body:body===undefined?undefined:body instanceof Uint8Array||body instanceof ArrayBuffer?body:JSON.stringify(body),cache:"no-store"});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){
  if(needAuth&&isAuthError(data,r.status)){clean();throw Error("Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.");}
  throw Error(data.message||data.msg||data.error_description||data.error||"Máy chủ trả về HTTP "+r.status);
 }
 return data;
}
const edge=(name,action,data={},opt={})=>request("/functions/v1/sagscxr-rns-"+name+(name==="attachments"?"?action="+encodeURIComponent(action):""),{method:"POST",body:name==="attachments"?data:{action,...data},...opt});
const rest=(table,params)=>request("/rest/v1/"+table+"?"+params);
const admin=()=>member?.active===true&&member?.role==="admin";
function nav(active){
 return '<nav class="nav"><a href="index.html" class="back">← QUAY LẠI THƯ VIỆN</a>'+
 '<a href="index.html" class="'+(active==="library"?"active":"")+'">VĂN BẢN</a>'+
 '<a href="read-sign.html" class="'+(active==="read-sign"?"active":"")+'">READ & SIGN</a>'+
 (admin()?'<a href="manage.html" class="'+(active==="manage"?"active":"")+'">QUẢN LÝ TÀI KHOẢN</a>':'')+
 '<button type="button" class="logout" id="logout">ĐĂNG XUẤT</button></nav>';
}
function shell(active,title,sub){
 root.innerHTML=nav(active)+
 '<section class="hero"><small>PHÒNG ĐIỀU HÀNH · SAGS-CXR</small><h1>'+title+'</h1><p>'+esc(sub)+'</p></section>'+
 '<div id="screen"></div><p class="footer">SAGSCXR-RNS · GITHUB PAGES · Dữ liệu lưu trên SUPABASE</p>';
 el("logout").onclick=()=>{clean();window.parent.document.getElementById("signout")?.click();};
 return el("screen");
}
function login(msg=""){
 root.innerHTML='<div class="auth"><section class="card"><h1>READ &amp; SIGN</h1>'+note(msg||"Đăng nhập tại MANAGER ON DUTY để sử dụng READ & SIGN.","fail")+'<button type="button" id="rns-retry" class="btn primary">THỬ LẠI</button></section></div>';
 el("rns-retry").onclick=()=>start();
}
function changePassword(){login("Vui lòng đổi mật khẩu tạm ở màn hình đăng nhập Manager.");}
async function start(){
 try{
  user=await request("/auth/v1/user");
  if(!user?.id)throw Error("Không nhận được thông tin đăng nhập.");
  if(user.app_metadata?.rns_must_change_password===true){changePassword(false);return;}
  const rows=await rest("sags_docs_members","select=user_id,role,active,display_name&user_id=eq."+encodeURIComponent(user.id)+"&limit=1");
  member=rows[0]||null;
  if(!member?.active)throw Error("Tài khoản chưa được ADMIN kích hoạt.");
  if(page==="manage"&&!admin()){root.innerHTML=note("Chỉ ADMIN được truy cập Quản lý tài khoản.","fail")+'<a href="index.html">← QUAY LẠI</a>';return;}
  if(page==="manage")await import("./manager.js?v=gh5-independent-access").then(m=>m.default(window.RNS));
  else if(page==="read-sign")await import("./readsign.js?v=gh1").then(m=>m.default(window.RNS));
  else await import("./library.js?v=gh2-mobile-direct-open").then(m=>m.default(window.RNS));
 }catch(e){clean();login(failMessage(e));}
}
async function init(){
 if(window.parent===window){location.replace("../index.html#read-sign");return;}
 await start();
}
const api={API,KEY,el,esc,fmt,normal,safeUrl,note,button,request,rest,edge,admin,shell,nav,login,changePassword,get user(){return user;},get member(){return member;}};
window.RNS=api;
void init();
return api;
})();
