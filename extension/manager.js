const $=id=>document.getElementById(id);
let items=[],all={},pageSize=100,currentPage=1,showAll=false,unlocked=false,editing=null,variantGroups=new Map();
const status=s=>{$('status').textContent=s;};
const date=t=>new Date(t).toLocaleDateString('zh-CN');
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
async function send(message){const result=await chrome.runtime.sendMessage(message);if(!result?.ok)throw new Error(result?.error||'请求失败');return result;}
async function importRecords(raw){
  const rows=DLM.backup(raw);let batch=[],bytes=0,added=0;
  const flush=async()=>{if(!batch.length)return;const r=await send({type:'import',backup:{format:'dlsite-completed',version:2,items:batch}});added+=r.added;batch=[];bytes=0;};
  for(const row of rows){const size=JSON.stringify(row).length;if(bytes+size>8*1024*1024)await flush();batch.push(row);bytes+=size;}
  await flush();return {added};
}
function link(href,label,cls){const a=el('a',cls,label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}
function sessionLabel(site,label){const state=all.auth?.[site];const node=$(site+'-state');node.textContent=label+' · '+(state?.state==='signedIn'?'已登录':state?.state==='signedOut'?'未登录':'待验证');node.classList.toggle('ok',state?.state==='signedIn');}
function updateState(){
  sessionLabel('dlsite','DLsite');sessionLabel('bgm','Bangumi');
  unlocked=all.auth?.dlsite?.state==='signedIn'&&all.auth?.bgm?.state==='signedIn';
  $('gate').hidden=unlocked;document.querySelectorAll('[data-auth]').forEach(n=>n.disabled=!unlocked);
  $('auth-detail').textContent=['dlsite','bgm'].map(k=>all.auth?.[k]?.message).filter(Boolean).join('；');
  $('count').textContent=items.length;
  const job=all.syncJob;
  $('sync-status').textContent=job?`${job.message||'等待更新'} · ${job.done}/${job.total} 部${job.finishedAt?' · '+new Date(job.finishedAt).toLocaleString('zh-CN'):''}`:'每小时更新作品资料 · 首次登录后请点击“立即更新资料”';
  $('taxonomy-status').textContent=`已识别 ${Object.values(all.taxonomy||{}).filter(x=>x.kind==='type').length} 种 DLsite 类型`;
}
function fillFilters(){
  const selected=$('type').value,genre=$('genre').value;
  $('type').replaceChildren(new Option('全部分类',''));
  const catalogue=new Map();
  for(const row of Object.values(all.taxonomy||{}))if(row.kind==='type'||row.kind==='category')catalogue.set(row.kind+':'+row.code,row);
  for(const item of items){if(item.typeCode)catalogue.set('type:'+item.typeCode,{kind:'type',code:item.typeCode,label:item.typeName||item.typeCode});if(item.category&&!catalogue.has('category:'+item.category))catalogue.set('category:'+item.category,{kind:'category',code:item.category,label:item.category});}
  for(const kind of ['category','type']){const group=document.createElement('optgroup');group.label=kind==='category'?'DLsite 大类':'DLsite 作品类型';for(const row of [...catalogue.values()].filter(x=>x.kind===kind).sort((a,b)=>a.label.localeCompare(b.label,'ja')))group.append(new Option(row.label,kind+':'+row.code));$('type').append(group);}
  $('type').value=selected;if($('type').selectedIndex<0)$('type').value='';
  $('genre').replaceChildren(new Option('全部题材',''));
  [...new Set(items.flatMap(x=>x.genres))].sort((a,b)=>a.localeCompare(b,'ja')).forEach(g=>$('genre').append(new Option(g,g)));
  $('genre').value=genre;if($('genre').selectedIndex<0)$('genre').value='';
}
function indexVariants(){
  const edges=new Map();variantGroups=new Map();
  const add=(id,other)=>{if(!edges.has(id))edges.set(id,new Set());edges.get(id).add(other);};
  for(const item of [...Object.values(all.variantCatalog||{}),...items])for(const row of item.variants||[]){add(item.id,row.id);add(row.id,item.id);}
  for(const id of edges.keys()){if(variantGroups.has(id))continue;const group=[id],seen=new Set(group);for(let i=0;i<group.length;i++)for(const other of edges.get(group[i])||[])if(!seen.has(other)){seen.add(other);group.push(other);}for(const key of group)variantGroups.set(key,group);}
}
async function refresh(){all=await chrome.storage.local.get(null);items=Object.entries(all).filter(([k])=>k.startsWith(DLM.prefix)).map(([,v])=>DLM.record(v)).filter(x=>!DLM.automaticOnly(x));const nextSize=DLA.normalize(all.appearance||{}).pageSize;if(nextSize!==pageSize){pageSize=nextSize;currentPage=1;showAll=false;}indexVariants();updateState();fillFilters();render();}
function card(item){
  const node=el('article','card');node.dataset.id=item.id;
  node.dataset.state=item.state;node.dataset.rating=item.ageRating;
  const anchor=link(item.url,undefined,'cover-link');anchor.setAttribute('aria-label',`${item.title} · ${item.id}，打开 DLsite`);
  const cover=el('div','cover');cover.classList.toggle('privacy-cover',DLM.sensitiveCover(item));cover.title=item.ageRating==='r18'?'R18':item.ageRating==='all'?'非 R18':'分级待确认';const fallback=el('span','placeholder','封面待更新');cover.append(fallback);
  const displayCover=item.customCover||item.cover;
  if(displayCover){const img=el('img');img.src=displayCover;img.alt=item.title;img.loading='lazy';img.referrerPolicy='no-referrer';img.onload=()=>fallback.remove();img.onerror=()=>{img.remove();fallback.textContent='封面暂时无法加载';};cover.append(img);}
  const stateBadge=el('span','check',item.state==='abandoned'?'✕':'✓');stateBadge.title=item.state==='abandoned'?'已抛弃':'已完成';cover.append(stateBadge);anchor.append(cover,el('span','work-id',item.id));
  const bgm=el('div','bgm-line');
  const badge=item.bgm.url?link(item.bgm.url,'已收录 BGM ↗','badge linked'):el('span','badge '+item.bgm.status,item.bgm.status==='absent'?'未收录 BGM':'BGM 待确认');
  badge.title=item.bgm.url|| (item.bgm.status==='absent'?'你已手动确认未收录':'搜索结果不确定，点击关联核对');
  const edit=el('button','edit-bgm','关联');edit.onclick=()=>openDialog(item.id);bgm.append(badge,edit);
  const title=el('div','title',item.title);title.title=item.title;
  const maker=el('div','meta',item.maker||'会社待更新');maker.title=item.maker;
  const type=el('div','meta',item.typeName||item.typeCode||'类型待更新');type.title=[item.typeName,...item.genres].join(' · ');
  const bottom=el('div','card-bottom');bottom.append(el('span','meta',date(item.addedAt)+' 收录'));
  const remove=el('button','remove',item.state==='abandoned'?'撤销抛弃':'撤销完成');remove.onclick=async()=>{remove.disabled=true;try{await send({type:'set',done:false,item});await refresh();status(`已撤销 ${item.id}`);}catch(e){status(e.message);remove.disabled=false;}};bottom.append(remove);
  node.append(anchor,bgm,title,maker,type,bottom);
  const tools=el('div','card-tools');const zoom=el('button',null,'放大');zoom.title='放大封面并拖动查看局部';zoom.disabled=!displayCover;zoom.onclick=()=>DLUI.zoom(item);
  const customize=el('button',null,'换封面');customize.title='为这部作品设置本地预览图';customize.onclick=()=>DLUI.cover(item);const state=el('button',null,item.state==='abandoned'?'改完成':'抛弃');state.onclick=async()=>{try{const value=item.state==='abandoned'?'completed':'abandoned';await send({type:'set',done:true,state:value,item:{...item,state:value}});await refresh();}catch(e){status(e.message);}};tools.append(zoom,customize,state);node.append(tools);
  if(item.sources.length){const provenance=el('div','meta','来源：'+[...new Set(item.sources.map(x=>x.site==='bgm'?'Bangumi':'ASMR.one'))].join(' / '));node.append(provenance);}
  const relatives=(variantGroups.get(item.id)||[]).filter(id=>id!==item.id);
  if(relatives.length){
    const details=el('details','variant-details');details.append(el('summary',null,`关联版本 · ${relatives.length}`));
    for(const id of relatives){const row=all[DLM.prefix+id]||all.variantCatalog?.[id]||item.variants.find(x=>x.id===id)||{id};const label=(row.label||row.typeName||'版本')+' · '+id;const a=link(row.url||DLM.defaultURL(id),label);a.title=row.title||id;details.append(a);const saved=all[DLM.prefix+id];details.append(el('span','meta',saved?.state==='abandoned'?'已抛弃':saved?'已收录 · 已完成':all.syncExclusions?.[id]?'已单独撤销':all.variantMarks?.[id]?'网页已完成 · 未入库':'未标记'));}
    node.append(details);
  }
  const rating=el('span','meta rating-status',item.ageRating==='r18'?'R18':item.ageRating==='all'?'非 R18':'分级待确认');rating.title=Object.entries(item.ratingEvidence||{}).map(([site,row])=>`${site}: ${row.rating==='r18'?'R18':'非 R18'} · ${row.detail}`).join('；')||'更新资料后自动判定';node.append(rating);
  const error=item.audioCanonicalError||item.metadataError||item.bgm.error;if(error){const warning=el('div','warning',error);warning.title=error;node.append(warning);}
  return node;
}
function goPage(page){currentPage=page;showAll=false;render();$('library').scrollIntoView({block:'start'});$('library').focus({preventScroll:true});}
function pagination(total,totalPages,start,end){
  const nav=$('pagination');nav.replaceChildren();nav.hidden=!total;if(!total)return;
  const summary=el('div','pagination-summary',showAll?`已显示全部 ${total} 部`:`第 ${currentPage} / ${totalPages} 页 · ${start+1}–${end} / ${total} 部`);summary.setAttribute('role','status');nav.append(summary);
  const row=el('div','page-buttons');
  const button=(label,page,disabled=false)=>{const b=el('button',null,label);b.type='button';b.disabled=disabled;b.onclick=()=>goPage(page);return b;};
  row.append(button('上一页',currentPage-1,showAll||currentPage<=1));
  const pages=new Set([1,totalPages]);
  if(totalPages<=9){for(let n=1;n<=totalPages;n++)pages.add(n);}
  else {const anchor=showAll?1:currentPage;const first=Math.max(2,Math.min(anchor-2,totalPages-5));for(let n=first;n<=Math.min(totalPages-1,first+4);n++)pages.add(n);}
  let previous=0;for(const n of [...pages].sort((a,b)=>a-b)){if(n>previous+1){const gap=el('span','page-gap','…');gap.setAttribute('aria-hidden','true');row.append(gap);}const b=button(String(n),n);b.setAttribute('aria-label',`第 ${n} 页`);if(!showAll&&n===currentPage)b.setAttribute('aria-current','page');row.append(b);previous=n;}
  row.append(button('下一页',currentPage+1,showAll||currentPage>=totalPages));nav.append(row);
  if(totalPages>9){const form=el('form','page-jump'),label=el('label',null,'跳至 '),input=el('input');input.type='number';input.min='1';input.max=String(totalPages);input.step='1';input.required=true;input.value=String(currentPage);input.setAttribute('aria-label','目标页码');label.append(input,document.createTextNode(' 页'));const submit=el('button',null,'前往');submit.type='submit';form.append(label,submit);form.onsubmit=e=>{e.preventDefault();if(form.reportValidity())goPage(Number(input.value));};nav.append(form);}
}
function render(){
  $('library').replaceChildren();$('more').hidden=true;$('pagination').replaceChildren();$('pagination').hidden=true;
  if(!unlocked){$('library').append(el('div','empty','登录两站后，在这里浏览你的封面作品库。'));return;}
  const q=$('search').value.trim().toLowerCase(),type=$('type').value,bgm=$('bgm-filter').value,genre=$('genre').value,recordState=$('record-state').value;
  const filtered=items.filter(x=>(!recordState||x.state===recordState)&&(!q||[x.id,x.title,x.maker,...x.genres].join(' ').toLowerCase().includes(q))&&(!type||(type==='type:'+x.typeCode||type==='category:'+x.category))&&(!genre||x.genres.includes(genre))&&(!bgm||x.bgm.status===bgm));
  const order=$('order').value==='asc'?1:-1;
  const groupKey=x=>$('group').value==='maker'?(x.maker||'会社待更新'):$('group').value==='type'?(x.typeName||x.typeCode||'类型待更新'):date(x.addedAt);
  filtered.sort((a,b)=>($('group').value==='date'?0:groupKey(a).localeCompare(groupKey(b),'ja'))||order*(a.addedAt-b.addedAt)||a.id.localeCompare(b.id));
  const totalPages=Math.max(1,Math.ceil(filtered.length/pageSize));currentPage=Math.max(1,Math.min(currentPage,totalPages));
  const start=showAll?0:(currentPage-1)*pageSize,end=showAll?filtered.length:Math.min(start+pageSize,filtered.length);
  const groups=new Map();for(const item of filtered.slice(start,end)){const key=groupKey(item);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
  for(const [key,group]of groups){const heading=el('h2','group-title',key);heading.append(el('span',null,`${group.length} 部`));const grid=el('div','grid');group.forEach(x=>grid.append(card(x)));$('library').append(heading,grid);}
  if(!filtered.length)$('library').append(el('div','empty',items.length?'没有匹配的作品。':'还没有记录。在 DLsite 标记完成，或通过编号补记。'));
  $('more').hidden=!filtered.length||(filtered.length<=pageSize&&!showAll);$('more').textContent=showAll?'恢复分页':'显示全部';$('more').setAttribute('aria-pressed',String(showAll));
  pagination(filtered.length,totalPages,start,end);
  window.dispatchEvent(new Event('library-rendered'));
}
function openDialog(id){
  editing=id;const item=items.find(x=>x.id===id);$('dialog-title').textContent=item.title+' · '+id;$('bgm-url').value=item.bgm.url;$('dialog-status').textContent=item.bgm.error||'';
  $('bgm-search').href='https://bgm.tv/subject_search/'+encodeURIComponent(item.title)+'?cat=all';$('candidates').replaceChildren();
  for(const candidate of item.bgm.candidates){const row=el('div','candidate');row.append(link(candidate.url,candidate.title||candidate.url));const use=el('button',null,'选用');use.type='button';use.onclick=()=>{$('bgm-url').value=candidate.url;};row.append(use);$('candidates').append(row);}
  $('bgm-dialog').showModal();
}
async function saveBgm(mode){try{await send({type:'linkBgm',id:editing,mode,url:$('bgm-url').value.trim()});$('bgm-dialog').close();await refresh();status('Bangumi 关联已保存。');}catch(e){$('dialog-status').textContent=e.message;}}
$('bgm-form').onsubmit=e=>{e.preventDefault();void saveBgm('linked');};$('bgm-absent').onclick=()=>saveBgm('absent');$('bgm-reset').onclick=()=>saveBgm('unknown');$('close-dialog').onclick=()=>$('bgm-dialog').close();
for(const id of ['search','group','order','type','genre','bgm-filter','record-state'])$(id).addEventListener(id==='search'?'input':'change',()=>{currentPage=1;render();});
$('more').onclick=()=>{showAll=!showAll;currentPage=1;render();};$('open').onclick=()=>chrome.runtime.openOptionsPage();
$('check-auth').onclick=async()=>{const b=$('check-auth');b.disabled=true;status('正在检测现有登录会话…');try{await send({type:'authCheck'});await refresh();status(unlocked?'双站登录已确认。可以浏览、标记或更新资料。':'尚未确认双站登录，请查看上方状态。');}catch(e){status(e.message);}finally{b.disabled=false;}};
$('sync').onclick=async()=>{try{const r=await send({type:'sync'});status(`已安排更新 ${r.queued} 部作品，窗口关闭后仍可继续。`);await refresh();}catch(e){status(e.message);}};
$('export').onclick=async()=>{try{await refresh();const blob=new Blob([JSON.stringify({format:'dlsite-completed',version:2,exportedAt:new Date().toISOString(),items},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`dlsite-library-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);status(`已导出 ${items.length} 条记录；不含登录信息。`);}catch(e){status(e.message);}};
$('import').onclick=()=>$('file').click();$('file').onchange=async()=>{const file=$('file').files[0];if(!file)return;$('import').disabled=true;try{if(file.size>100*1024*1024)throw new Error('备份不得超过 100 MB');const raw=JSON.parse(await file.text());const r=await importRecords(raw);await refresh();status(`新增 ${r.added} 部作品，已有记录保留。`);}catch(e){status('导入失败：'+e.message+'。如已有部分记录导入，可重试，重复编号会跳过。');}finally{$('file').value='';$('import').disabled=!unlocked;}};
$('add-form').onsubmit=async e=>{e.preventDefault();try{const inputs=$('ids').value.trim().split(/[\s,，;；]+/).filter(Boolean);const rows=inputs.map(value=>{const p=DLM.productURL(value);const id=p?.id||value.toUpperCase();if(!DLM.validId(id))throw new Error('请使用有效 RJ / BJ / VJ 编号或 DLsite 作品链接');return {id,title:id,url:p?.url,addedAt:Date.now(),completedAt:Date.now()};});const r=await send({type:'import',backup:{format:'dlsite-completed',version:2,items:rows}});$('ids').value='';status(`已补记 ${r.added} 部，正在自动获取封面。`);await refresh();}catch(e){status(e.message);}};
let refreshTimer;chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  const keys=Object.keys(changes);
  if(keys.some(k=>k.startsWith(DLM.prefix)||k==='auth'||k==='variantCatalog'||k==='syncExclusions'||k==='appearance'||k==='variantMarks')){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>refresh().catch(e=>status(e.message)),150);}
  else if(changes.syncJob||changes.taxonomy){if(changes.syncJob)all.syncJob=changes.syncJob.newValue;if(changes.taxonomy){all.taxonomy=changes.taxonomy.newValue;fillFilters();}updateState();}
});
(async()=>{await refresh();await send({type:'status'});await refresh();})().catch(e=>status(e.message));
