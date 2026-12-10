'use strict';
/* E-REPORT FORM 0.1 – independent draft-only pilot. No legacy runtime or Firebase. */
(function(root){
const TABLE='ereport_form_drafts', SOURCE='bd4e3a0f3ac8bdbed29a6159b6aff4cc1b5aeabe';
const names={fsags421:'FSAGS 42.1',fsags423:'FSAGS 42.3',fsags551:'FSAGS 55.1',fsags54:'FSAGS 54',fsags94:'FSAGS 94',fsags208:'FSAGS 208'};
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const button=(label,fn,cls='')=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b};
const normalize=v=>String(v??'').trim().toUpperCase().replace(/\s/g,'');
const keyOf=f=>normalize(f.arrival)+'|'+normalize(f.departure);
const clock=(n,type)=>Number.isInteger(n)&&n>=0&&n<2880?String(Math.floor(n%1440/60)).padStart(2,'0')+(type==='time'?':':'')+String(n%60).padStart(2,'0'):'';
function eligible(reg,flight,id){
 if(!['fsags54','fsags94'].includes(id))return true;
 const config=reg.carrierConfiguration,code=normalize(flight.airline),no=normalize(flight.departure||flight.arrival);
 const carriers=Object.entries(config.carriers);
 const exact=carriers.find(([k,c])=>k===code||c.prefixes.includes(code));
 const matches=carriers.flatMap(([k,c])=>c.prefixes.map(p=>[k,p])).filter(([k,p])=>no.startsWith(p)).sort((a,b)=>b[1].length-a[1].length);
 const carrier=exact?.[0]||matches[0]?.[0];
 return !!carrier&&config.forms[id]?.enabled===true&&config.forms[id].carriers.includes(carrier);
}
function initialValues(form,f,day){
 const vals={};const prefix={fsags421:'f421_',fsags423:'',fsags551:'f551_'}[form.id];
 const add=(k,v)=>{if(v!=null&&v!==''&&form.fields.some(x=>x.key===k))vals[k]=String(v)};
 if(prefix!==undefined){
  const fields={date:day,fltBefore:f.arrival,fltAfter:f.departure,acType:f.aircraft_type,regn:f.aircraft_reg,bay:f.bay};
  for(const [k,v] of Object.entries(fields))add(prefix+k,v);
  for(const [k,n] of [['sta',f.sta_min],['std',f.std_min]]){const ff=form.fields.find(x=>x.key===prefix+k);if(ff)add(ff.key,clock(n,ff.type))}
  add(prefix+'route2','CXR');
 }else if(form.id==='fsags208'){add('f208_date',day);add('f208_flightNo',f.departure);add('f208_acType',f.aircraft_type)}
 else{const p=form.id==='fsags54'?'FSAGS54_':'clc94_';add(p+'acType',f.aircraft_type);add(p+'acReg',f.aircraft_reg)}
 return vals;
}
function checkRegistry(r){
 if(r.schemaVersion!==1||r.sourceCommit!==SOURCE||r.forms.length!==6)throw Error('Sai phiên bản bộ biểu mẫu');
 for(const f of r.forms){if(!names[f.id]||new Set(f.fields.map(x=>x.key)).size!==f.fields.length)throw Error('Sai cấu trúc mẫu '+f.id);
 for(const p of f.pages)if(!p.image.startsWith('./ereport/forms/')||!p.width||!p.height)throw Error('Sai trang nền');
 for(const x of f.fields)if(!f.pages.some(p=>p.id===x.pageId)||![x.x,x.y,x.w,x.h].every(Number.isFinite)||x.x<0||x.y<0||x.w<=0||x.h<=0||x.x+x.w>1.001||x.y+x.h>1.001||!['text','date','number','computed','checkbox','textarea','time','signature'].includes(x.type))throw Error('Sai tọa độ/trường '+x.key)}
 return r;
}
function cleanValues(form,raw){
 const out={};for(const x of form.fields){const v=raw?.[x.key];if(x.type==='checkbox'){if(typeof v==='boolean')out[x.key]=v}
 else if(x.type==='signature')continue;
 else if(typeof v==='string'&&v.length<=4000)out[x.key]=v}
 return out;
}
async function latest(ctx,day,flight,form){
 const {data,error}=await ctx.db.from(TABLE).select('revision,field_values,flight_snapshot,saved_at,saved_by').eq('service_date',day).eq('flight_key',keyOf(flight)).eq('form_id',form.id).order('revision',{ascending:false}).limit(1).maybeSingle();
 if(error)throw Error(error.message);return data;
}
async function persist(ctx,day,flight,form,values,revision){
 const prev=await latest(ctx,day,flight,form);
 if((prev?.revision||0)!==revision)throw Error('Máy khác đã lưu phiên bản mới. Tải lại và đối chiếu; bản đang nhập chưa bị mất.');
 const {data,error}=await ctx.db.from(TABLE).insert({service_date:day,flight_key:keyOf(flight),form_id:form.id,revision:revision+1,template_commit:SOURCE,flight_snapshot:flight,field_values:cleanValues(form,values)}).select('revision,saved_at,saved_by').single();
 if(error)throw Error(error.code==='23505'?'Xung đột phiên bản. Tải lại và đối chiếu.':error.message);return data;
}
let instance=null,registryPromise=null;
const registry=()=>registryPromise??=(fetch('./ereport/registry.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Không tải được bộ mẫu');return r.json()}).then(checkRegistry).catch(e=>{registryPromise=null;throw e}));
function mount(host,ctx){
 if(!ctx?.db||ctx.role!=='ADMIN'){host.textContent='Chỉ ADMIN được mở bản thử nghiệm.';return}
 if(instance?.host===host&&instance.owner===ctx.userId)return;
 let reg,day=ctx.date,flights=[],flight=null,form=null,values={},revision=0,dirty=false,busy=false,ticket=0,pageId=null,zoom=1;
 const status=el('div','er-status','Đang tải bộ mẫu…'),toolbar=el('div','er-tools'),list=el('div','er-list'),formsBox=el('div','er-forms'),work=el('div','er-work'),dialog=el('dialog','er-dialog');
 const dateInput=el('input');dateInput.type='date';dateInput.value=day;dateInput.setAttribute('aria-label','Ngày khai thác');
 const query=el('input');query.type='search';query.placeholder='Tìm số chuyến / đăng bạ';query.setAttribute('aria-label','Tìm chuyến bay');
 const msg=(s,bad=false)=>{status.textContent=s;status.classList.toggle('bad',bad)};
 const leave=()=>!busy&&(!dirty||confirm('Bản nháp đang có thay đổi chưa lưu. Bỏ thay đổi?'));
 const invalidate=()=>{ticket++;form=null;flight=null;values={};revision=0;dirty=false;work.replaceChildren();formsBox.replaceChildren()};
 instance={host,owner:ctx.userId,leave,busy:()=>busy,dirty:()=>dirty,dispose:()=>{ticket++;host.replaceChildren();}};
 const chooseDay=()=>{if(!leave()){dateInput.value=day;return}day=dateInput.value;invalidate();loadFlights()};
 dateInput.onchange=chooseDay;query.oninput=renderFlights;
 toolbar.append(dateInput,query,button('Tải lịch',()=>{if(!leave())return;invalidate();loadFlights()}));
 const warning=el('div','er-pilot','BẢN THỬ NGHIỆM — chỉ nhập và lưu NHÁP. Chưa được dùng thay biểu mẫu chính thức. Chữ ký, công thức nghiệp vụ và xuất bản chính thức chưa kích hoạt.');
 host.replaceChildren(el('h2','er-heading','E-REPORT FORM'),warning,toolbar,status,list,formsBox,work,dialog);
 async function loadFlights(){
  const req=++ticket;flights=[];list.replaceChildren();msg('Đang lấy lịch bay MANAGER ngày '+day+'…');
  try{reg=await registry();const {data,error}=await ctx.db.from('ops_flights').select('id,service_date,arrival,departure,aircraft_type,aircraft_reg,airline,sta_min,std_min,bay,arrival_route,departure_route').eq('service_date',day).order('sta_min',{ascending:true}).limit(1000);if(req!==ticket)return;if(error)throw Error(error.message);flights=data||[];renderFlights();msg(flights.length+' cặp chuyến từ lịch bay đã lưu. Không tạo chuyến giả.')}
  catch(e){if(req===ticket)msg(e.message,true)}
 }
 function renderFlights(){
  list.replaceChildren();const q=normalize(query.value);
  const matches=flights.filter(f=>normalize([f.arrival,f.departure,f.aircraft_reg,f.airline].join(' ')).includes(q));
  for(const f of matches){const b=button((f.arrival||'—')+' / '+(f.departure||'—')+' · '+(f.aircraft_reg||'Chưa có đăng bạ'),()=>selectFlight(f),'er-flight');b.classList.toggle('active',flight?.id===f.id);b.append(el('small','',clock(f.sta_min,'time')+' / '+clock(f.std_min,'time')+' · Bãi '+(f.bay??'—')));list.append(b)}
  if(!matches.length)list.append(el('p','','Không có chuyến phù hợp.'));
 }
 function selectFlight(f){
  if(!leave())return;
  if(flights.filter(x=>keyOf(x)===keyOf(f)).length!==1||keyOf(f)==='|'){msg('Trùng hoặc thiếu số hiệu chuyến. Cần đối chiếu lịch trước khi tạo hồ sơ.',true);return}
  invalidate();flight=f;renderFlights();formsBox.append(el('h3','','Biểu mẫu · '+keyOf(f)));
  const bar=el('div','er-form-buttons');for(const x of reg.forms.filter(x=>eligible(reg,f,x.id)))bar.append(button(names[x.id],()=>openForm(x)));formsBox.append(bar);
  msg('Chọn biểu mẫu. Không tự xác nhận các checklist.');
 }
 async function openForm(x){
  if(!flight||!leave())return;
  const req=++ticket,f=flight;form=null;dirty=false;work.replaceChildren();msg('Đang tải bản nháp '+names[x.id]+'…');
  try{const saved=await latest(ctx,day,f,x);if(req!==ticket)return;
   form=x;revision=saved?.revision||0;values=saved?cleanValues(x,saved.field_values):initialValues(x,f,day);
   pageId=x.pages[0].id;zoom=1;renderWork();msg(saved?'Đã tải bản nháp phiên bản '+revision:'Bản nháp mới; thông tin lịch bay cần được đối chiếu.');
  }catch(e){if(req===ticket)msg(e.message,true)}
 }
 function renderWork(){
  if(!form)return;work.replaceChildren();
  const actions=el('div','er-actions');actions.append(el('strong','',names[form.id]+' · Bản nháp '+(revision||'mới')),
   button('LƯU NHÁP',save,'primary'),button('Tải lại bản đã lưu',()=>openForm(form)));
  const controls=el('div','er-actions');for(const p of form.pages)controls.append(button('Trang '+(form.pages.indexOf(p)+1),()=>{pageId=p.id;renderWork()},pageId===p.id?'active':''));
  controls.append(button('−',()=>{zoom=Math.max(1,zoom-.25);renderWork()}),button('+',()=>{zoom=Math.min(3,zoom+.25);renderWork()}),button('Vừa màn hình',()=>{zoom=1;renderWork()}));
  work.append(actions,controls);
  const viewport=el('div','er-viewport'),sheet=el('div','er-sheet'),page=form.pages.find(p=>p.id===pageId);
  sheet.style.width=(zoom*100)+'%';sheet.style.aspectRatio=page.width+'/'+page.height;
  const img=el('img');img.src=page.image;img.alt=names[form.id]+' trang '+(form.pages.indexOf(page)+1);sheet.append(img);
  const fields=form.fields.filter(f=>f.pageId===pageId);
  for(const field of fields){const v=values[field.key],b=button(field.type==='checkbox'?(v===true?'✓':''):field.type==='signature'?'':String(v??''),()=>edit(field),'er-field');
   b.setAttribute('aria-label',field.label||field.key);b.title=field.label||field.key;
   b.style.left=field.x*100+'%';b.style.top=field.y*100+'%';b.style.width=field.w*100+'%';b.style.height=field.h*100+'%';
   b.style.fontSize=((field.fontSize||18)/page.width*100)+'cqw';b.style.fontFamily=field.fontFamily||'Arial';b.style.fontWeight=field.fontWeight||'normal';b.style.textAlign=field.align||'left';b.style.color=field.textColor||'#003b8e';
   if(field.type==='signature'||field.type==='computed'){b.disabled=true;b.classList.add('er-locked')}
   if(field.type==='checkbox')b.classList.add('er-check');sheet.append(b);
  }
  viewport.append(sheet);work.append(viewport);
  const accessible=el('details','er-accessible');accessible.append(el('summary','','Nhập theo danh sách ô (khi màn hình nhỏ)'));
  const rows=el('div','er-accessible-list');for(const field of fields){const b=button((field.label||field.key)+' · '+(field.type==='checkbox'?(values[field.key]===true?'✓':'Chưa đánh dấu'):String(values[field.key]??'—')),()=>edit(field));b.disabled=['computed','signature'].includes(field.type);rows.append(b)}accessible.append(rows);work.append(accessible);
 }
 function edit(field){
  if(busy||!form||['computed','signature'].includes(field.type))return;
  dialog.replaceChildren(el('h3','',field.label||field.key));
  const type=field.type,prev=values[field.key];
  if(type==='checkbox'){
   dialog.append(button('Đánh dấu',()=>set(true),'primary'),button('Bỏ dấu',()=>set(false)),button('Hủy',()=>dialog.close()));
  }else{
   const input=el(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=['date','time','number'].includes(type)?type:'text';if(type==='number')input.step='any';input.value=prev??'';input.setAttribute('aria-label',field.label||field.key);input.maxLength=4000;
   dialog.append(input,button('Xác nhận',()=>{if(!input.checkValidity())return input.reportValidity();set(input.value)},'primary'),button('Hủy',()=>dialog.close()));
  }
  dialog.showModal();dialog.querySelector('input,textarea,button')?.focus();
  function set(v){values[field.key]=v;dirty=true;dialog.close();renderWork();msg('Có thay đổi chưa lưu.')}
 }
 async function save(){
  if(busy||!form||!flight)return;busy=true;
  const end=ctx.beginWrite?.()||(()=>{});msg('Đang lưu nháp vào Supabase…');
  try{const saved=await persist(ctx,day,flight,form,values,revision);revision=saved.revision;dirty=false;renderWork();msg('ĐÃ LƯU NHÁP · phiên bản '+revision)}
  catch(e){msg('CHƯA LƯU: '+e.message,true)}finally{busy=false;end()}
 }
 loadFlights();
}
root.SagsEreportForm={mount,unmount:()=>{instance?.dispose();instance=null},leave:()=>!instance||instance.leave(),busy:()=>!!instance?.busy(),dirty:()=>!!instance?.dirty(),_test:{keyOf,eligible,initialValues,checkRegistry,cleanValues,persist,latest}};
})(typeof window==='undefined'?globalThis:window);
