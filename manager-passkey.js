'use strict';
/* Supabase Auth WebAuthn/Passkey: no biometric samples, passwords or private keys
   are read or stored by Manager. Only Supabase's official SDK creates sessions. */
(function(root){
 const supported=()=>root.isSecureContext===true&&typeof root.PublicKeyCredential==='function'&&!!navigator.credentials;
 function bind({getClient,getUser,canManage,onSignedIn}){
  const $=id=>document.getElementById(id),sign=$('managerPasskeySignIn'),password=$('signin'),security=$('managerSecurity'),dialog=$('managerPasskeyDialog'),add=$('managerPasskeyAdd'),close=$('managerPasskeyClose'),list=$('managerPasskeyList'),status=$('managerPasskeyStatus'),authErr=$('authErr');
  if(!sign||!password||!security||!dialog)return null;
  const label=sign.querySelector('span');
  let operating=false,loginBusy=false,epoch=0;
  const controls=[$('managerOpenSignup'),$('managerOpenRecovery')].filter(Boolean);
  function refreshButtons(){sign.disabled=operating||loginBusy;add.disabled=operating||!canManage();close.disabled=operating;security.disabled=operating;for(const b of controls)b.disabled=operating||loginBusy;label.textContent=operating&&!dialog.open?'ĐANG XÁC THỰC…':'ĐĂNG NHẬP SINH TRẮC HỌC';}
  function message(target,error){
   const code=error?.code||error?.name||'',raw=String(error?.message||'');
   const texts={passkey_disabled:'Sinh trắc học chưa được kích hoạt trên hệ thống. Dùng email và mật khẩu.',NotAllowedError:'Đã hủy hoặc hết thời gian xác thực.',AbortError:'Đã hủy xác thực.',ERROR_CEREMONY_ABORTED:'Đã hủy xác thực.',webauthn_credential_not_found:'Passkey chưa đăng ký hoặc đã bị thu hồi.',webauthn_credential_exists:'Passkey này đã được đăng ký.',webauthn_challenge_expired:'Phiên xác thực hết hạn. Vui lòng thử lại.',too_many_passkeys:'Đã đạt giới hạn Passkey.',email_not_confirmed:'Email chưa được xác minh.',user_banned:'Tài khoản đã bị khóa.'};
   target.textContent=texts[code]||(/passkey_disabled|passkey.*disabled|passkeys? not enabled/i.test(raw)?texts.passkey_disabled:/notallowed|cancel|aborted/i.test(raw)?texts.NotAllowedError:raw||'Chưa thực hiện được xác thực. Vui lòng thử lại.');
  }
  function requireSdk(client,method){if(typeof client?.auth?.[method]!=='function')throw Error('Phiên bản thư viện chưa hỗ trợ Passkey. Vui lòng cập nhật trang hoặc đăng nhập bằng mật khẩu.');return client.auth;}
  async function authenticate(){
   if(operating||loginBusy||password.disabled)return;
   if(!supported()){authErr.textContent='Thiết bị hoặc trình duyệt chưa hỗ trợ Passkey. Dùng email và mật khẩu.';return;}
   operating=true;password.disabled=true;authErr.textContent='';refreshButtons();
   try{
    const auth=requireSdk(await getClient(),'signInWithPasskey');
    const {data,error}=await auth.signInWithPasskey();if(error)throw error;
    if(!data?.session||!data?.user?.id)throw Error('Chưa xác nhận phiên đăng nhập.');
    $('password').value='';await onSignedIn();
   }catch(e){message(authErr,e);}
   finally{operating=false;password.disabled=loginBusy;refreshButtons();}
  }
  async function current(expected){
   if(!expected||!canManage()||getUser()?.id!==expected)throw Error('Phiên đăng nhập đã thay đổi.');
   const auth=await getClient().then(c=>c.auth);const {data,error}=await auth.getUser();
   if(error||data?.user?.id!==expected||getUser()?.id!==expected||!canManage())throw Error('Phiên đăng nhập đã hết hạn.');
   if(typeof auth.passkey?.list!=='function')throw Error('Phiên bản thư viện chưa hỗ trợ quản lý Passkey.');
   return auth;
  }
  const node=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
  const when=x=>x?new Date(x).toLocaleString('vi-VN'):'—';
  async function renderList(uid,token){
   const auth=await current(uid);const {data,error}=await auth.passkey.list();if(error)throw error;
   if(epoch!==token||!dialog.open||getUser()?.id!==uid)return;
   if(!Array.isArray(data))throw Error('Chưa nhận được danh sách Passkey.');
   list.replaceChildren();
   if(!data.length){list.append(node('p','Chưa có Passkey.','manager-passkey-empty'));return;}
   for(const p of data){
    if(!p?.id)continue;
    const item=node('div',null,'manager-passkey-item'),info=node('div',null,'manager-passkey-info'),title=node('strong',p.friendly_name||'Passkey');
    info.append(title,node('small','Tạo: '+when(p.created_at)),node('small','Dùng gần nhất: '+when(p.last_used_at)));
    const actions=node('div',null,'manager-passkey-actions'),rename=node('button','ĐỔI TÊN'),remove=node('button','THU HỒI');rename.type=remove.type='button';
    rename.onclick=()=>{if(operating)return;const name=prompt('Tên Passkey',p.friendly_name||'Passkey');if(name===null||!name.trim()||name.trim().length>120)return;void manage(uid,async a=>{const {error}=await a.passkey.update({passkeyId:p.id,friendlyName:name.trim()});if(error)throw error;},'Đã đổi tên.');};
    remove.onclick=()=>{if(operating||!confirm('Thu hồi Passkey này? Có thể đăng nhập bằng mật khẩu.'))return;void manage(uid,async a=>{const {error}=await a.passkey.delete({passkeyId:p.id});if(error)throw error;},'Đã thu hồi.');};
    actions.append(rename,remove);item.append(info,actions);list.append(item);
   }
  }
  async function manage(uid,action,done){
   if(operating)return;operating=true;refreshButtons();status.textContent='Đang xử lý…';const token=epoch;
   try{const auth=await current(uid);await action(auth);if(epoch!==token||!dialog.open)return;status.textContent=done;await renderList(uid,token);}
   catch(e){if(epoch===token)message(status,e);}
   finally{operating=false;refreshButtons();}
  }
  async function open(){
   if(!canManage()||operating)return;const user=getUser(),token=++epoch;list.replaceChildren();$('managerPasskeyIdentity').textContent=user.email||'';status.textContent='Đang tải…';dialog.showModal();operating=true;refreshButtons();
   try{await renderList(user.id,token);if(epoch===token)status.textContent='';}
   catch(e){if(epoch===token)message(status,e);}
   finally{operating=false;refreshButtons();}
  }
  sign.onclick=authenticate;security.onclick=open;
  add.onclick=()=>{if(!supported()){status.textContent='Thiết bị hoặc trình duyệt chưa hỗ trợ Passkey.';return;}const uid=getUser()?.id;void manage(uid,async auth=>{if(typeof auth.registerPasskey!=='function')throw Error('Thư viện chưa hỗ trợ Passkey.');const {data,error}=await auth.registerPasskey();if(error)throw error;if(!data?.id)throw Error('Chưa xác nhận tạo Passkey.');},'Đã thêm Passkey.');};
  close.onclick=()=>{if(!operating)dialog.close();};dialog.addEventListener('cancel',e=>{if(operating)e.preventDefault();});dialog.addEventListener('close',()=>{epoch++;list.replaceChildren();status.textContent='';});
  refreshButtons();
  return {show(){security.classList.remove('hidden');refreshButtons();},hide(){epoch++;security.classList.add('hidden');if(dialog.open)dialog.close();list.replaceChildren();},busy:()=>operating,setLoginBusy(v){loginBusy=!!v;refreshButtons();}};
 }
 root.SagsPasskeyV384={bind,supported};
})(window);
