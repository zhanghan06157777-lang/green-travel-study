import {esc} from '../task/view.mjs?v=20261209-batch3';
const codePattern=/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/;
const statuses={final:'匹配，已结束',unfinished:'匹配，尚未结束',missing:'后台未找到',invalid:'格式异常',backendOnly:'未在本次输入中出现'};

// Parse the existing owner-only CSV export, including escaped quotes/newlines.
export function readSummaryCSV(text){
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 const input=String(text).replace(/^\uFEFF/,'');
 for(let i=0;i<input.length;i++){
  const c=input[i];
  if(quoted){if(c==='"'){if(input[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
  if(c===','||c==='\n'||c==='\r'){
   row.push(cell);cell='';closed=false;
   if(c!==','){if(c==='\r'&&input[i+1]==='\n')i++;rows.push(row);row=[];}
  }else if(c==='"'&&!cell&&!closed){quoted=true;}
  else{if(closed||c==='"')throw Error('CSV格式异常，请重新读取后台摘要。');cell+=c;}
 }
 if(quoted)throw Error('CSV引号未闭合，请重新读取后台摘要。');
 if(cell||row.length||closed){row.push(cell);rows.push(row);}
 const header=rows.shift()||[];
 if(!['return_code','session_id','stage'].every(k=>header.includes(k)))throw Error('后台摘要格式无效，请刷新后重试。');
 return rows.filter(r=>r.some(Boolean)).map(r=>{
  if(r.length!==header.length)throw Error('后台摘要列数不一致，请重试。');
  const get=k=>r[header.indexOf(k)]||'';
  const record={code:get('return_code'),id:get('session_id'),stage:get('stage'),condition:get('condition')};
  if(!codePattern.test(record.code)||!record.id||!['rules','task','reward','final'].includes(record.stage))throw Error('后台摘要记录无效，请联系研究者。');
  return record;
 });
}

export function reconcileCodes(text,records){
 if(String(text).length>200000)throw Error('随机码输入过长，请分批核对。');
 const tokens=String(text).split(/[\s,，;；]+/).map(v=>v.replace(/^["'“”]+|["'“”]+$/g,'')).filter(Boolean);
 if(!tokens.length)throw Error('请先粘贴随机码。');
 const backend=new Map();
 for(const r of records){if(backend.has(r.code))throw Error('后台出现重复随机码，无法可靠核对。');backend.set(r.code,r);}
 const valid=new Map(),invalid=[];
 for(const token of tokens){const code=token.toUpperCase();if(!codePattern.test(code)){invalid.push(token);continue;}valid.set(code,(valid.get(code)||0)+1);}
 const rows=[...valid].map(([code,occurrences])=>{const r=backend.get(code);return {code,occurrences,id:r?.id||'',condition:r?.condition||'',status:!r?'missing':r.stage==='final'?'final':'unfinished'};});
 rows.push(...invalid.map(code=>({code,occurrences:1,id:'',condition:'',status:'invalid'})));
 const backendOnly=records.filter(r=>!valid.has(r.code));
 const counts={entries:tokens.length,unique:valid.size,duplicateExtra:[...valid.values()].reduce((sum,n)=>sum+n-1,0),invalid:invalid.length,matchedFinal:rows.filter(r=>r.status==='final').length,matchedUnfinished:rows.filter(r=>r.status==='unfinished').length,missing:rows.filter(r=>r.status==='missing').length,backendOnly:backendOnly.length};
 return {counts,rows,backendOnly};
}

export function renderStats(stats){
 if(!stats)return '<p class="audit-note">分阶段统计暂不可用，请稍后刷新；下方仍显示访问记录列表。</p>';
 const items=[['访问记录',stats.total],['已开始识别',stats.started],['已提交场景',stats.submitted],['已结束',stats.finalized],['有奖励资格',stats.eligible],['缺少外部编号',stats.missingPid]];
 return '<div class="audit-stats">'+items.map(([label,n])=>`<div><span>${label}</span><strong>${esc(n)}</strong></div>`).join('')+'</div>'+`<p class="audit-note">当前筛选范围：未开始 ${esc(stats.rules)} 条。各指标可能重叠；访问记录数、已结束数及奖励资格数均不等于独立被试人数或有效问卷数。未传入外部编号时，无法跨浏览器识别同一人。</p>`;
}

export function renderAudit(result){
 const c=result.counts;
 const metrics=[['粘贴条数',c.entries],['唯一有效格式码',c.unique],['重复填写次数',c.duplicateExtra],['格式异常',c.invalid],['匹配且已结束',c.matchedFinal],['匹配但未结束',c.matchedUnfinished],['后台未找到',c.missing],['后台未出现在输入中',c.backendOnly]];
 const table=rows=>'<div class="table-scroll"><table><thead><tr><th>随机码 / 输入</th><th>出现次数</th><th>核对结果</th><th>组别</th></tr></thead><tbody>'+rows.map(r=>`<tr><td class="mono">${esc(r.code)}</td><td>${r.occurrences}${r.occurrences>1?'（重复填写）':''}</td><td>${statuses[r.status]}</td><td>${r.condition==='engagement'?'参与':r.condition==='completion'?'完成':'—'}</td></tr>`).join('')+'</tbody></table></div>';
 return '<div class="audit-stats">'+metrics.map(([label,n])=>`<div><span>${label}</span><strong>${n}</strong></div>`).join('')+'</div><p class="audit-note">核对成功不等于问卷有效，也不能证明独立人数。未出现的后台记录可能来自测试、未回收问卷或重复访问，不能自动删除。结果仅代表此次读取时点。</p>'+table(result.rows)+'<details><summary>查看后台未在本次输入中出现的记录（'+c.backendOnly+'）</summary>'+table(result.backendOnly.map(r=>({...r,occurrences:0,status:'backendOnly'})))+'</details>';
}

export function auditCSV(result){
 const safe=value=>{let v=String(value??'');if(/^[\s]*[=+\-@]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"';};
 const rows=[['return_code_or_input','occurrences','result','session_id','condition'],...result.rows.map(r=>[r.code,r.occurrences,statuses[r.status],r.id,r.condition]),...result.backendOnly.map(r=>[r.code,0,statuses.backendOnly,r.id,r.condition])];
 return '\uFEFF'+rows.map(r=>r.map(safe).join(',')).join('\r\n');
}
