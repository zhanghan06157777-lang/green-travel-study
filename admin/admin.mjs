import {readSummaryCSV,reconcileCodes,renderAudit,auditCSV,renderStats} from './audit.mjs?v=20261209-batch3';
import {config} from '../config.mjs?v=20261209-batch3';import {esc} from '../task/view.mjs?v=20261209-batch3';import {renderDetail,time} from './render.mjs?v=20261209-batch3';
import {createResponseGate} from './response-gate.mjs?v=20261209-batch3';
import {createDeleteFlow,renderRecordActions,renderDeleteConfirmation,clampRecordPage} from './deletion.mjs?v=20261209-batch3';
const sessionGate=createResponseGate(),detailGate=createResponseGate();
const $=id=>document.getElementById(id);let session=null,page=0,total=0,detail=null,generation=0,history=true,references=false,deleteDialog=null;
let auditEpoch=0,auditResult=null;
function invalidateAudit({clearInput=false}={}){auditEpoch++;auditResult=null;$('audit-result').innerHTML='';$('audit-status').textContent='';$('audit-download').disabled=true;$('audit-run').disabled=false;if(clearInput)$('audit-input').value='';}
const error=message=>{$('error').textContent=message||'';};
async function auth(path,body,token){const r=await fetch(config.supabaseUrl+'/auth/v1/'+path,{method:'POST',credentials:'omit',headers:{apikey:config.publishableKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});let data;try{data=await r.json();}catch{data={};}if(!r.ok)throw Error('登录失败或已过期，请检查账号、密码及邮箱验证状态。');return data;}
function setSession(data){session={accessToken:data.access_token,refreshToken:data.refresh_token,expiresAt:Date.now()+(data.expires_in||3600)*1000};}
function clear(){invalidateAudit({clearInput:true});$('stats').innerHTML='';sessionGate.invalidate();detailGate.invalidate();deleteFlow.invalidate();if(deleteDialog?.open)deleteDialog.close();else{deleteDialog?.remove();deleteDialog=null;}session=null;detail=null;generation++;$('notice').textContent='';$('records').innerHTML='';$('detail').innerHTML='';$('detail').hidden=true;$('workspace').hidden=true;$('logout').hidden=true;$('login-panel').hidden=false;$('login').reset();}
async function api(action,params=new URLSearchParams(),options={}){
 return sessionGate.run(async()=>{
 if(!session)throw Error('请先登录。');
 if(session.expiresAt<Date.now()+30000){try{setSession(await sessionGate.run(()=>auth('token?grant_type=refresh_token',{refresh_token:session.refreshToken})));}catch(e){clear();throw e;}}
 const url=new URL(config.apiUrl);url.searchParams.set('action',action);for(const [k,v]of params)url.searchParams.set(k,v);
 const r=await fetch(url,{method:options.method||'GET',credentials:'omit',cache:'no-store',headers:{apikey:config.publishableKey,Authorization:'Bearer '+session.accessToken,...(options.body?{'Content-Type':'application/json'}:{})},body:options.body?JSON.stringify(options.body):undefined,signal:AbortSignal.timeout(25000)});
 if(!r.ok){let body;try{body=await r.json();}catch{}if(r.status===401)clear();throw Error(body?.error||'请求失败，请重试。');}
 return action==='admin-export'?await r.text():await r.json();
 });
}
const params=()=>{const p=new URLSearchParams(new FormData($('filters')));p.set('page',String(page));return p;};
function download(data,name,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function load({clamp=false}={}){const current=++generation;invalidateAudit();$('stats').innerHTML='';error('');try{const result=await api('admin-list',params());if(current!==generation)return false;total=result.total;$('stats').innerHTML=renderStats(result.stats);if(clamp){const next=clampRecordPage(page,total);if(next!==page){page=next;return load({clamp:true});}}$('records').innerHTML=result.records.map(r=>`<tr><td class="mono">${esc(r.code)}</td><td>${esc(r.external_id||'未传入')}${r.external_count>1?'（重复编号）':''}</td><td>${r.condition==='engagement'?'参与':'完成'}</td><td>${r.stage==='final'?'已结束':r.stage==='reward'?'结算中':r.stage==='task'?'识别中':'规则页'}</td><td>${r.summary.submittedSceneCount} / ${r.summary.retainedMarkCount}</td><td>${r.eligible===null?'未确认':r.eligible?'有，待发放':'无'}</td><td>${esc(time(r.created_at))}</td><td>${renderRecordActions(r)}</td></tr>`).join('');$('count').textContent=`共 ${total} 条访问记录 · 第 ${page+1} 页`;$('previous').disabled=page===0;$('next').disabled=(page+1)*25>=Math.min(total,10025);return true;}catch(e){error(e.message);return false;}}
function askDelete(record){return new Promise(resolve=>{let accepted=false;const dialog=document.createElement('dialog');deleteDialog=dialog;dialog.className='delete-dialog';dialog.setAttribute('aria-labelledby','delete-heading');dialog.innerHTML=renderDeleteConfirmation(record);dialog.onclick=e=>{const decision=e.target.closest('[data-decision]')?.dataset.decision;if(decision){accepted=decision==='confirm';dialog.close();}};dialog.oncancel=()=>{accepted=false;};dialog.onclose=()=>{dialog.remove();if(deleteDialog===dialog)deleteDialog=null;resolve(accepted);};document.body.append(dialog);dialog.showModal();});}
const deleteFlow=createDeleteFlow({ask:askDelete,remove:record=>api('admin-delete',new URLSearchParams(),{method:'POST',body:record}),onDeleted:async()=>{
 detailGate.invalidate();detail=null;$('detail').hidden=true;$('detail').innerHTML='';generation++;
 $('records').innerHTML='';total=Math.max(0,total-1);page=clampRecordPage(page,total);$('count').textContent='列表正在刷新…';$('previous').disabled=true;$('next').disabled=true;
 $('notice').textContent='已删除该样本记录。';const activeSession=session,refresh=load({clamp:true}),refreshGeneration=generation;
 if(!await refresh&&session===activeSession&&generation===refreshGeneration)error('删除已成功，列表刷新失败，请点击“查询 / 刷新”。');
},onError:e=>error(e.message)});
$('login').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;error('');try{const f=new FormData(e.currentTarget);setSession(await auth('token?grant_type=password',{email:f.get('email'),password:f.get('password')}));$('login').reset();await api('admin-list',new URLSearchParams());$('login-panel').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;page=0;await load();}catch(e){clear();error(e.message);}finally{button.disabled=false;}});
$('logout').onclick=async()=>{const token=session?.accessToken;clear();error('');if(token)try{await auth('logout?scope=local',null,token);}catch{error('本页面已退出；网络未确认远端退出，请关闭页面。');}};
$('filters').onsubmit=e=>{e.preventDefault();page=0;load();};$('previous').onclick=()=>{if(page>0){page--;load();}};$('next').onclick=()=>{if((page+1)*25<Math.min(total,10025)){page++;load();}};
$('export').onclick=async()=>{error('');try{download(await api('admin-export',params()),'green-travel-summary.csv','text/csv;charset=utf-8');}catch(e){error(e.message);}};
$('records').onclick=async e=>{const deletion=e.target.closest('[data-delete]');if(deletion){error('');$('notice').textContent='';await deleteFlow.run({id:deletion.dataset.delete,code:deletion.dataset.code});return;}const button=e.target.closest('[data-record]');if(!button)return;error('');try{detail=await detailGate.run(()=>api('admin-detail',new URLSearchParams({id:button.dataset.record})),{latest:true});$('detail').innerHTML=renderDetail(detail,{history,references});$('detail').hidden=false;}catch(e){error(e.message);}};
$('detail').onclick=e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action==='close'){detailGate.invalidate();$('detail').hidden=true;$('detail').innerHTML='';detail=null;}if(action==='json'&&detail)download(JSON.stringify(detail,null,2),detail.code+'.json','application/json');};
$('detail').onchange=e=>{if(e.target.id==='history')history=e.target.checked;if(e.target.id==='references')references=e.target.checked;if(detail)$('detail').innerHTML=renderDetail(detail,{history,references});};

$('audit-input').oninput=()=>invalidateAudit();
$('audit-run').onclick=async()=>{
 const input=$('audit-input').value;
 invalidateAudit();const epoch=auditEpoch;
 $('audit-run').disabled=true;$('audit-status').textContent='正在读取全部后台记录并核对…';
 try{
  reconcileCodes(input,[]); // Validate input before requesting private data.
  const csv=await api('admin-export',new URLSearchParams());
  if(epoch!==auditEpoch||!session)return;
  auditResult=reconcileCodes(input,readSummaryCSV(csv));
  $('audit-result').innerHTML=renderAudit(auditResult);
  $('audit-status').textContent='核对完成 · 全部后台记录（不受上方列表筛选影响） · '+new Date().toLocaleString('zh-CN');
  $('audit-download').disabled=false;
 }catch(e){if(epoch===auditEpoch&&session)$('audit-status').textContent=e.message.includes('1000')?'后台记录超过1000条，本次未进行核对。此功能读取全部记录，上方筛选不能缩小核对范围；请联系维护者扩展读取能力。':e.message;}
 finally{if(epoch===auditEpoch)$('audit-run').disabled=false;}
};
$('audit-download').onclick=()=>{if(session&&auditResult)download(auditCSV(auditResult),'credamo-code-check.csv','text/csv;charset=utf-8');};
