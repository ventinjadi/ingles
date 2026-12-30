"use strict";
(() => {
const cfg=CLOUD_CONFIG, $=s=>document.querySelector(s);let bridge=null, resourcePromise=null;
const authKey="ingles-aquarela-auth-v1", legacyKey="ingles-aquarela-lesson-1-v1";
const lesson="n01-l01", table="ingles_aquarela_progress";
let session=null, uid=null, draft=null, timer=null, active=false, refreshing=null, running=null, generation=0;
const clone=v=>JSON.parse(JSON.stringify(v));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const read=k=>{try{return JSON.parse(localStorage.getItem(k)||"null")}catch{return null}};
const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
const remove=k=>{try{localStorage.removeItem(k)}catch{}};
const draftKey=()=> "ingles-aquarela-progress-v2:"+uid+":"+lesson;
const empty=()=>bridge.clean({});
const clean=v=>bridge.clean(v||{});
function normalizeAuth(v){if(!v?.access_token||!v?.refresh_token)return null;return {access_token:v.access_token,refresh_token:v.refresh_token,expires_at:v.expires_at||Math.floor(Date.now()/1000)+(v.expires_in||3600)}}
function stashAuth(v){session=normalizeAuth(v);if(session)write(authKey,session);return session;}
function status(message,kind=""){for(const id of ["#syncStatus","#mobileSync"]){const n=$(id);n.textContent=message;n.classList.toggle("sync-error",kind==="error");n.classList.toggle("sync-good",kind==="good")}}
function loginMessage(message,waiting=false){const n=$("#loginMessage");n.textContent=message;n.classList.toggle("waiting",waiting);$("#loginSubmit").disabled=waiting;}
function saveDraft(){return uid&&draft?write(draftKey(),draft):false;}
class ApiError extends Error{constructor(status,message){super(message);this.status=status;}}
async function request(path,{method="GET",body,token,prefer}={}){
 const headers={apikey:cfg.key,Accept:"application/json"};if(token)headers.Authorization="Bearer "+token;if(body!==undefined)headers["Content-Type"]="application/json";if(prefer)headers.Prefer=prefer;
 const r=await fetch(cfg.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(15000),referrerPolicy:"no-referrer"});
 const txt=await r.text();let payload=null;if(txt){try{payload=JSON.parse(txt)}catch{payload=null}}
 if(!r.ok)throw new ApiError(r.status,payload?.message||payload?.msg||payload?.error_description||"Falha na conexão.");
 return payload;
}
async function refresh(force=false){
 if(refreshing)return refreshing;
 const run=async()=>{
  const stored=read(authKey);const oldToken=session?.access_token;if(stored?.refresh_token&&stored.refresh_token!==session?.refresh_token)session=stored;
  if(!session)throw new ApiError(401,"Entre novamente.");
  if(!force&&session.expires_at>Math.floor(Date.now()/1000)+60)return session.access_token;
  if(force&&stored?.access_token&&stored.access_token!==oldToken&&stored.expires_at>Date.now()/1000+60){session=stored;return session.access_token;}
  const out=await request("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:session.refresh_token}});
  if(!stashAuth(out))throw new ApiError(401,"Sessão expirada.");
  return session.access_token;
 };
 refreshing=(navigator.locks?.request?navigator.locks.request("ingles-aquarela-refresh",run):run()).finally(()=>{refreshing=null});
 return refreshing;
}
async function authorized(path,options={}){
 let token=await refresh(false);
 try{return await request(path,{...options,token});}catch(err){if(err.status!==401)throw err;token=await refresh(true);return request(path,{...options,token})}
}
function filter(){return "user_id=eq."+encodeURIComponent(uid)+"&lesson_id=eq."+lesson;}
async function pull(){const rows=await authorized("/rest/v1/"+table+"?"+filter()+"&select=state,revision,updated_at");if(!Array.isArray(rows))throw Error("Não foi possível consultar o progresso.");return rows[0]||null}
function merge(base,local,remote){
 base=clean(base);local=clean(local);remote=clean(remote);
 const add=(a,b)=>[...new Set([...a,...b])];
 const diffSet=(b,l,r)=>{const bs=new Set(b),ls=new Set(l),res=new Set(r);for(const x of l)if(!bs.has(x))res.add(x);for(const x of b)if(!ls.has(x))res.delete(x);return [...res].sort((a,b)=>String(a).localeCompare(String(b)))};
 const cards={...remote.cards};for(const key of Object.keys(local.cards))if(local.cards[key]!==base.cards[key])cards[key]=local.cards[key];
 const workbook={...remote.workbook};for(const [key,value] of Object.entries(local.workbook||{}))if(!eq(value,base.workbook?.[key]))workbook[key]=value;
 return clean({done:add(remote.done,local.done),cards,attempts:remote.attempts+Math.max(0,local.attempts-base.attempts),best:Math.max(remote.best,local.best),missed:diffSet(base.missed,local.missed,remote.missed),slow:local.slow!==base.slow?local.slow:remote.slow,sceneDone:add(remote.sceneDone,local.sceneDone),grammarDone:add(remote.grammarDone,local.grammarDone),workbook});
}
// The public GitHub Pages shell contains no lesson content or internal Drive links.
async function loadPrivateCourse(){
 if(bridge)return;
 if(resourcePromise)return resourcePromise;
 resourcePromise=(async()=>{
  const path="/rest/v1/ingles_aquarela_resources?resource_group=in.(core,n01-l01)&select=resource_path,mime_type,content_base64&order=resource_path.asc";
  const rows=await authorized(path);
  if(!Array.isArray(rows)||!rows.length)throw new Error("Material indisponível.");
  const resources=new Map(),urls={};
  for(const row of rows){
   if(!row?.resource_path||!row.content_base64||!["application/javascript","application/json","image/webp"].includes(row.mime_type))continue;
   const bytes=Uint8Array.from(atob(row.content_base64),x=>x.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:row.mime_type}));
   resources.set(row.resource_path,{url,mime:row.mime_type});
   if(row.mime_type==="image/webp")urls[row.resource_path]=url;
  }
  window.EnglishAssets=urls;
  for(const name of ["catalog.js","data.js","app.js"]){
   const item=resources.get(name);if(!item||item.mime!=="application/javascript")throw Error("Material incompleto: "+name);
   await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src=item.url;script.onload=()=>{URL.revokeObjectURL(item.url);resolve()};script.onerror=()=>reject(new Error("Não foi possível carregar a lição."));document.body.appendChild(script)});
  }
  bridge=window.StudyBridge;if(!bridge)throw Error("Conteúdo indisponível.");
 })();
 return resourcePromise;
}
function showCourse(){
 active=true;$("#loginShell").hidden=true;$("#courseLayout").hidden=false;$("#password").value="";bridge.open();
}
function showLogin(msg=""){
 active=false;clearTimeout(timer);generation++;$("#courseLayout").hidden=true;$("#loginShell").hidden=false;bridge?.close();uid=null;draft=null;$("#password").value="";loginMessage(msg);
}
async function connect(){
 const user=await authorized("/auth/v1/user");if(!user?.id)throw new ApiError(401,"Sessão inválida.");
 const access=await authorized("/rest/v1/cultivo_allowed_users?select=user_id&user_id=eq."+encodeURIComponent(user.id));
 if(!Array.isArray(access)||!access.length)throw new ApiError(403,"Esta conta não tem acesso ao Cultivo.");
 uid=user.id;await loadPrivateCourse();$("#accountLabel").textContent=user.email||"Minha conta";const row=await pull();const canonical=clean(row?.state), rev=Number(row?.revision||0);
 const cached=read(draftKey());const legacy=read(legacyKey);
 draft={base:canonical,revision:rev,current:canonical,dirty:false,replace:false,legacy:false};
 if(cached?.dirty&&cached.current){
  draft.current=cached.replace?clean(cached.current):merge(cached.base,cached.current,canonical);
  draft.dirty=true;draft.replace=!!cached.replace;draft.legacy=!!cached.legacy;
 }else if(legacy&&typeof legacy==="object"){
  // The first successful login migrates the previous device-only state.
  const old=clean(legacy);
  draft.current=row?{...merge(empty(),old,canonical),attempts:Math.max(old.attempts,canonical.attempts)}:old;
  draft.dirty=true;draft.legacy=true;
 }
 saveDraft();bridge.apply(draft.current,false);showCourse();
 if(draft.dirty){status("Salvando…");void flush()}else status(row?"Sincronizado":"Aguardando primeiro estudo","good");
}
async function login(email,password){
 loginMessage("Entrando na sua conta…",true);
 try{
  const response=await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password}});
  if(!stashAuth(response))throw new ApiError(401,"Não foi possível iniciar a sessão.");
  await connect();
 }catch(err){
  if(err.status===400||err.status===401||err.status===403){remove(authKey);session=null;}
  showLogin(err.status===403?"Esta conta não tem acesso ao Cultivo.":err.status===400||err.status===401?"E-mail ou senha incorretos, ou sessão expirada.":"Não foi possível conectar ao banco. Tente novamente.");
 }finally{$("#password").value="";$("#loginSubmit").disabled=false;}
}
function queue(value,options={}){
 if(!active||!uid||!draft)return;
 draft.current=clean(value);draft.dirty=true;draft.replace=draft.replace||!!options.replace;const kept=saveDraft();status(kept?"Salvando…":"Salvando… (sem cópia local)",kept?"":"error");
 clearTimeout(timer);timer=setTimeout(()=>void flush(),260);
}
async function writeRow(remote,desired){
 const rev=Number(remote?.revision||0);
 const body={state:desired,revision:rev+1,updated_at:new Date().toISOString()};
 if(!remote){
  try{const rows=await authorized("/rest/v1/"+table+"?select=state,revision,updated_at",{method:"POST",body:{...body,user_id:uid,lesson_id:lesson},prefer:"return=representation"});return Array.isArray(rows)?rows[0]:null}catch(err){if(err.status===409)return null;throw err;}
 }
 const rows=await authorized("/rest/v1/"+table+"?"+filter()+"&revision=eq."+rev+"&select=state,revision,updated_at",{method:"PATCH",body,prefer:"return=representation"});
 return Array.isArray(rows)?rows[0]:null;
}
async function flushTask(myGeneration){
 if(!active||!uid||!draft)return false;
 let attempts=0;
 try{
  while(draft.dirty&&attempts++<4){
   if(!active||generation!==myGeneration)return false;
   const captured=clone(draft);status("Sincronizando…");
   const remote=await pull();if(!active||generation!==myGeneration)return false;
   const canonical=clean(remote?.state),rev=Number(remote?.revision||0);
   const desired=captured.replace||rev===captured.revision?clean(captured.current):merge(captured.base,captured.current,canonical);
   const result=await writeRow(remote,desired);
   if(!active||generation!==myGeneration)return false;
   if(!result)continue;
   const synced=clean(result.state);
   // Keep changes made during the network request and retry with the new base.
   const changed=!eq(draft.current,captured.current)||draft.replace!==captured.replace;
   const replacement=changed&&draft.replace&&!captured.replace;
   const later=changed?(replacement?draft.current:merge(captured.current,draft.current,synced)):synced;
   if(captured.legacy)remove(legacyKey);
   draft={base:synced,revision:Number(result.revision),current:later,dirty:changed,replace:replacement,legacy:false};
   saveDraft();bridge.apply(later,!eq(later,captured.current)&&!changed);
  }
  if(draft.dirty){status("Pendente · tente sincronizar","error");return false;}
  status("Sincronizado","good");return true;
 }catch(err){
   if(generation===myGeneration&&active)status(saveDraft()?"Pendente · salvo neste aparelho":"Pendente · mantenha o aplicativo aberto","error");
   return false;
 }
}
function flush(){
 if(running)return running;
 const g=generation;running=flushTask(g).finally(()=>{running=null;if(active&&draft?.dirty&&g!==generation)void flush()});
 return running;
}
async function syncNow(){
 if(!active||!draft)return;
 if(draft.dirty){await flush();return;}
 const g=generation;
 try{status("Sincronizando…");const row=await pull();if(!active||generation!==g)return;
 if(draft.dirty)return void flush();const canonical=clean(row?.state);
 if(Number(row?.revision||0)>draft.revision){draft={base:canonical,current:canonical,revision:Number(row.revision),dirty:false,replace:false,legacy:false};saveDraft();bridge.apply(canonical,true)}
 status(row?"Sincronizado":"Aguardando primeiro estudo","good");
 }catch(err){status("Não foi possível sincronizar","error");}
}
async function signOut(){
 if(draft?.dirty&&!await flush()&&!confirm("Há progresso pendente que está salvo apenas neste dispositivo. Sair mesmo assim? Ele será enviado ao fazer login novamente."))return;
 try{await authorized("/auth/v1/logout?scope=local",{method:"POST"});}catch{}
 remove(authKey);session=null;showLogin();location.reload();
}
$("#loginForm").addEventListener("submit",ev=>{ev.preventDefault();void login($("#email").value.trim(),$("#password").value)});
$("#passwordToggle").addEventListener("click",()=>{const p=$("#password");p.type=p.type==="password"?"text":"password";$("#passwordToggle").textContent=p.type==="password"?"Mostrar":"Ocultar";$("#passwordToggle").setAttribute("aria-label",p.type==="password"?"Mostrar senha":"Ocultar senha")});
$("#signOut").addEventListener("click",signOut);$("#syncNow").addEventListener("click",syncNow);
window.addEventListener("online",syncNow);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void syncNow()});
window.addEventListener("focus",()=>void syncNow());
window.EnglishCloud={queue};
(async()=>{session=read(authKey);if(!session?.refresh_token){loginMessage("");return;}
loginMessage("Restaurando sessão…",true);
try{await connect();}catch(err){if([400,401,403].includes(err.status)){remove(authKey);session=null;}showLogin(err.status===403?"Esta conta não tem acesso ao Cultivo.":err.status===401?"Sua sessão expirou. Entre novamente.":"Não foi possível carregar o progresso. Entre novamente.");}finally{$("#loginSubmit").disabled=false;}
})();
})();
