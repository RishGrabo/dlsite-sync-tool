importScripts('shared.js','appearance-shared.js','source-sync.js','variants.js','update-core.js','release-updates.js');
const FLOORS=['home','maniax','girls','garumani','soft','pro','books','comic','bl','tl','app','ai'];
let writes=Promise.resolve(), creating, checking, running, network=Promise.resolve();
const serial=fn=>{const p=writes.then(fn);writes=p.catch(()=>{});return p;};
const get=async key=>(await chrome.storage.local.get(key))[key];
async function logEvent(kind,message){await serial(async()=>{const log=await get('activityLog')||[];log.unshift({at:Date.now(),kind,message:DLM.str(message,300)});await chrome.storage.local.set({activityLog:log.slice(0,150)});});}
async function restoreIcon(){
  const appearance=await get('appearance');
  if(!appearance?.icon){await chrome.action.setIcon({path:{16:'icons/icon-16.png',32:'icons/icon-32.png',48:'icons/icon-48.png'}});return;}
  const bitmap=await createImageBitmap(await (await fetch(appearance.icon)).blob());
  const images={};for(const size of [16,32,48]){const canvas=new OffscreenCanvas(size,size),ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0,size,size);images[size]=ctx.getImageData(0,0,size,size);}bitmap.close();await chrome.action.setIcon({imageData:images});
}
async function initializeAppearance(){await restoreIcon().catch(()=>{});const version=chrome.runtime.getManifest().version;if(await get('lastVersion')!==version){await logEvent('version',`已升级至 ${version}：关联版本仅网页标记，音声统一归入日语原版，新增 R18 封面显示开关并更名。`);await chrome.storage.local.set({lastVersion:version});}}
async function parser(op,page,extra={}) {
  if(!await chrome.offscreen.hasDocument()) {
    creating ||= chrome.offscreen.createDocument({url:'offscreen.html',reasons:['DOM_PARSER'],justification:'解析 DLsite 与 Bangumi 页面以读取作品资料及登录状态'}).finally(()=>{creating=null;});
    await creating;
  }
  const result=await chrome.runtime.sendMessage({target:'parser',op,html:page.html,url:page.url,...extra});
  if(!result?.ok)throw new Error(result?.error||'页面解析失败');return result.result;
}
async function page(url) {
  const task=network.then(async()=>{
    await new Promise(resolve=>setTimeout(resolve,750));
    return fetchPage(url);
  });
  network=task.catch(()=>{});return task;
}
async function fetchPage(url) {
  const u=new URL(url);
  if(u.protocol!=='https:' || !(/(^|\.)dlsite\.com$/.test(u.hostname)||['bgm.tv','bangumi.tv','chii.in'].includes(u.hostname)))throw new Error('不支持的网站地址');
  const response=await fetch(url,{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error(`网站返回 ${response.status}，稍后重试或打开网站完成验证`);
  const html=await response.text();if(html.length>6000000)throw new Error('页面过大，未解析');
  return {html,url:response.url};
}
async function auth(force=false) {
  const cached=await get('auth');
  if(!force&&cached?.checkedAt>Date.now()-5*60000)return cached;
  if(checking)return checking;
  checking=(async()=>{
    const probe=async(site,url)=>{try{return {...await parser('session',await page(url),{site}),checkedAt:Date.now()};}catch(e){return {state:'unknown',message:e.message,checkedAt:Date.now()};}};
    const [dlsite, bgm]=await Promise.all([
      probe('dlsite','https://www.dlsite.com/home/mypage/userbuy'),
      (async()=>{
        const preferred=cached?.bgm?.origin;
        const origins=[...new Set([preferred,'https://bgm.tv','https://bangumi.tv','https://chii.in'].filter(Boolean))];
        let last;
        for(const origin of origins){last=await probe('bgm',origin+'/settings');if(last.state==='signedIn')return {...last,origin};}
        return last;
      })()
    ]);
    const result={dlsite,bgm,checkedAt:Date.now()};await chrome.storage.local.set({auth:result});return result;
  })().finally(()=>{checking=null;});return checking;
}
async function requireAuth(){const a=await auth();if(a.dlsite?.state!=='signedIn'||a.bgm?.state!=='signedIn')throw new Error('请先登录 DLsite 和 Bangumi，并在作品库点击“重新检测登录”。');return a;}
async function taxonomyMerge(items) {
  if(!items?.length)return;
  await serial(async()=>{
    const data=await get('taxonomy')||{};
    for(const row of items)if(['type','category','genre'].includes(row.kind)&&typeof row.code==='string'&&typeof row.label==='string')data[row.kind+':'+row.code]={...row,updatedAt:Date.now()};
    await chrome.storage.local.set({taxonomy:data});
  });
}
async function patch(id,fn){return serial(async()=>{const key=DLM.prefix+id,old=await get(key);if(!old)return;const result=DLM.record(fn(DLM.record(old)));await chrome.storage.local.set({[key]:result});return result;});}
async function bgmAgeEvidence(url,fallback){
  if(fallback?.kind==='explicit')return fallback;
  const canonical=DLM.bgmURL(url);if(!canonical)return fallback||null;
  const id=canonical.split('/').pop();
  const task=network.then(async()=>{
    await new Promise(resolve=>setTimeout(resolve,750));
    const response=await fetch('https://api.bgm.tv/v0/subjects/'+id,{credentials:'omit',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
    if(!response.ok)return fallback||null;
    const data=await response.json();if(String(data.id)!==id||typeof data.nsfw!=='boolean')return fallback||null;
    return {rating:data.nsfw?'r18':'all',kind:'flag',at:Date.now(),detail:'Bangumi API nsfw'};
  }).catch(()=>fallback||null);network=task.catch(()=>{});return task;
}
async function bgmRefresh(item,a) {
  const origin=a.bgm.origin||'https://bgm.tv';
  const fetchSubject=async url=>parser('subject',await page(url.replace('https://bgm.tv',origin)),{id:item.id});
  if(item.bgm.url){let found;try{found=await fetchSubject(item.bgm.url);}catch(e){const ageEvidence=await bgmAgeEvidence(item.bgm.url,item.bgm.ageEvidence);return {...item.bgm,ageEvidence,error:e.message};}return {...item.bgm,title:found.title,ageEvidence:await bgmAgeEvidence(item.bgm.url,found.ageEvidence||item.bgm.ageEvidence),checkedAt:Date.now(),error:''};}
  const found=new Map();
  for(const keyword of [...new Set([item.id,item.title!==item.id?item.title:''].filter(Boolean))]){
    const list=await parser('search',await page(`${origin}/subject_search/${encodeURIComponent(keyword)}?cat=all`));
    list.forEach(x=>found.set(x.url,x));
  }
  const candidates=[...found.values()].slice(0,12);
  const exact=[];
  for(const candidate of candidates.slice(0,4)) {
    try{const result=await fetchSubject(candidate.url);if(result.exact)exact.push(result);}catch{}
  }
  if(exact.length===1)return DLM.bgm({...exact[0],ageEvidence:await bgmAgeEvidence(exact[0].url,exact[0].ageEvidence),status:'linked',checkedAt:Date.now(),manual:false});
  return {...item.bgm,candidates,checkedAt:Date.now(),error:candidates.length?'找到候选条目，请核对关联':'搜索未找到可确认的条目；这不代表 Bangumi 一定未收录'};
}
async function refreshItem(id,a) {
  let item=await get(DLM.prefix+id);
  const libraryItem=Boolean(item);
  if(!item){const data=await chrome.storage.local.get(['variantCatalog','variantMarks']);if(!data.variantMarks?.[id])return;item=data.variantCatalog?.[id]||{id};}
  item=DLM.record(item);
  try{
    const parsed=await parser('product',await page(item.url),{id});
    await taxonomyMerge(parsed.taxonomy);
    await patch(id,old=>({...old,...parsed.item,ratingEvidence:{...old.ratingEvidence,...parsed.item.ratingEvidence}}));
    item={...item,...parsed.item};
    await DLV.reconcile(parsed.item);
  }catch(e){await patch(id,old=>({...old,metadataError:e.message}));await logEvent('error',`${id} DLsite 更新失败：${e.message}`);}
  if(!libraryItem||!await get(DLM.prefix+id))return;
  const snapshot=JSON.stringify(item.bgm);
  try{
    const value=await bgmRefresh(item,a);
    // A manual edit or deletion made while fetching must never be overwritten.
    await patch(id,old=>JSON.stringify(old.bgm)===snapshot?{...old,bgm:value}:old);
  }catch(e){await patch(id,old=>JSON.stringify(old.bgm)===snapshot?{...old,bgm:{...old.bgm,error:e.message}}:old);await logEvent('error',`${id} Bangumi 更新失败：${e.message}`);}
}
async function enqueue(ids,full=false) {
  await serial(async()=>{
    let job=await get('syncJob');
    if(job && !job.finishedAt){job.pending=[...new Set([...job.pending,...ids])];job.total=job.done+job.pending.length;}
    else job={pending:ids,done:0,total:ids.length,startedAt:Date.now(),floorIndex:full?0:FLOORS.length,failures:0};
    job.message='等待更新';await chrome.storage.local.set({syncJob:job});
  });
  await chrome.alarms.create('continueSync',{delayInMinutes:0.5,periodInMinutes:0.5});
}
async function runJob(){
  if(running)return running;
  running=(async()=>{
    const job=await get('syncJob');if(!job)return;
    let a;try{a=await requireAuth();}catch(e){await chrome.storage.local.set({syncJob:{...job,message:'已暂停：'+e.message}});return;}
    const start=Date.now();
    // Save after every item. A suspended worker resumes from durable storage on the next alarm.
    while(Date.now()-start<18000){
      const current=await get('syncJob');if(!current)return;
      if(current.pending.length){
        const id=current.pending[0];await chrome.storage.local.set({syncJob:{...current,message:`正在更新 ${id}`}});
        await refreshItem(id,a);
        await serial(async()=>{const latest=await get('syncJob');latest.pending=latest.pending.filter(x=>x!==id);latest.done++;await chrome.storage.local.set({syncJob:latest});});
      }else if(current.floorIndex<FLOORS.length){
        const floor=FLOORS[current.floorIndex];let error='';
        try{const rows=await parser('taxonomy',await page(`https://www.dlsite.com/${floor}/`));if(!rows.length)throw new Error('未识别到分类');await taxonomyMerge(rows);}catch(e){error=e.message;}
        await serial(async()=>{const latest=await get('syncJob');latest.floorIndex++;if(error)latest.failures++;latest.message=`分类目录 ${latest.floorIndex}/${FLOORS.length}`;await chrome.storage.local.set({syncJob:latest});});
      }else{
        await chrome.storage.local.set({syncJob:{...current,finishedAt:Date.now(),message:`本轮结束：${current.done} 部作品；分类源失败 ${current.failures} 个。单部失败详情见作品卡片。`},lastSync:Date.now()});
        await chrome.alarms.clear('continueSync');await logEvent('sync',`资料更新结束：${current.done} 部作品，分类源失败 ${current.failures} 个。`);return;
      }
    }
  })().catch(async e=>{const job=await get('syncJob');if(job)await chrome.storage.local.set({syncJob:{...job,message:'更新中断，下次重试：'+e.message}});}).finally(()=>{running=null;});return running;
}
async function syncAll(){await requireAuth();const all=await chrome.storage.local.get(null);const ids=[...new Set([...Object.keys(all).filter(k=>k.startsWith(DLM.prefix)).map(k=>k.slice(DLM.prefix.length)),...Object.keys(all.variantMarks||{})])];await enqueue(ids,true);await logEvent('sync',`已安排更新 ${ids.length} 部作品及分类目录。`);void runJob();return {queued:ids.length};}
async function setup(){
  if(!await chrome.alarms.get('hourlySync'))await chrome.alarms.create('hourlySync',{delayInMinutes:60,periodInMinutes:60});
  // Non-destructive migration: keep original keys and timestamps, back up v1 before changing records.
  await serial(async()=>{
    const all=await chrome.storage.local.get(null);if(all.schemaVersion===2)return;
    const original=Object.entries(all).filter(([k])=>k.startsWith(DLM.prefix));
    const seed=await fetch(chrome.runtime.getURL('catalog.json')).then(r=>r.json());
    const updated={schemaVersion:2,taxonomy:all.taxonomy||Object.fromEntries(seed.entries.map(x=>[x.kind+':'+x.code,x]))};
    if(!all.v1SafetyBackup)updated.v1SafetyBackup={format:'dlsite-completed',version:1,items:original.map(([,v])=>v)};
    for(const [key,v]of original)updated[key]=DLM.record(v);
    await chrome.storage.local.set(updated);
  });
  await DLV.initialize();
}
chrome.runtime.onInstalled.addListener(()=>{void setup().then(initializeAppearance);void DLR.init().catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{void DLR.init().catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{void initializeAppearance();});
chrome.runtime.onStartup.addListener(()=>{void DLS.start({automatic:true}).catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{void setup().then(async()=>{const last=await get('lastSync');if(!last||last<Date.now()-3600000)await syncAll().catch(()=>{});else if((await get('syncJob'))?.pending?.length){await chrome.alarms.create('continueSync',{delayInMinutes:0.5,periodInMinutes:0.5});void runJob();}});});
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name==='releaseCheck')void DLR.check().catch(()=>{});
  if(alarm.name==='hourlySync')void auth(true).then(async()=>{await syncAll();await DLS.start({automatic:true});}).catch(()=>{});
  if(alarm.name==='continueSync')void runJob();
  if(alarm.name==='sourceContinue')void DLS.run();
});
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(s.id!==chrome.runtime.id||!m||m.target==='parser')return;
  const internal=s.url?.startsWith(chrome.runtime.getURL(''));
  (async()=>{
    await setup();
    if(internal&&['releaseStatus','releaseCheck','releaseRepository','releaseBundle'].includes(m.type))return DLR.handle(m);
    if(m.type==='sessionEvidence'){
      const u=new URL(s.url),site=/(^|\.)dlsite\.com$/.test(u.hostname)?'dlsite':['bgm.tv','bangumi.tv','chii.in'].includes(u.hostname)?'bgm':null;
      if(site!==m.site||!['signedIn','signedOut'].includes(m.evidence?.state))throw new Error('无效的登录状态来源');
      await serial(async()=>{const a=await get('auth')||{};a[site]={state:m.evidence.state,name:DLM.str(m.evidence.name,80),username:site==='bgm'?DLM.str(m.evidence.username,80):'',origin:site==='bgm'?u.origin:undefined,checkedAt:Date.now()};a.checkedAt=Math.min(a.dlsite?.checkedAt||0,a.bgm?.checkedAt||0);await chrome.storage.local.set({auth:a});});return {};
    }
    if(m.type==='authCheck'&&internal)return {auth:await auth(true)};
    if(m.type==='sync'&&internal)return syncAll();
    if(m.type==='status'&&internal)return {auth:await auth(),job:await get('syncJob')};
    if(internal&&['sourceStart','sourcePause','sourceSettings','sourceResolve','sourceGoogle','sourceSkipBgm','sourceUndoSkipBgm'].includes(m.type))return DLS.handle(m);
    if(m.type==='appearance'&&internal){
      const appearance=DLA.normalize(m.value);await chrome.storage.local.set({appearance});await restoreIcon();
      if(m.log)await logEvent('appearance','已保存外观设置（颜色、背景或布局）。');return {};
    }
    if(m.type==='customCover'&&internal){
      await requireAuth();if(!DLM.validId(m.id))throw new Error('编号无效');
      const image=DLA.localImage(m.image);if(m.image&&!image)throw new Error('自定义封面格式无效或过大');
      const item=await patch(m.id,old=>({...old,customCover:image}));if(!item)throw new Error('作品记录不存在');
      await logEvent('cover',`${m.id}：${image?'已设置自定义封面':'已恢复 DLsite 封面'}。`);return {};
    }
    if(m.type==='set'){
      await requireAuth();const item=DLM.record(m.item);let saved;
      await serial(async()=>{const key=DLM.prefix+item.id,old=await get(key),archived=(await get('variantLibraryCleanupBackup'))?.items?.find(x=>x.id===item.id),exclusions=await get('syncExclusions')||{};
        if(m.done===true){saved=DLM.record({...old,...m.item,title:item.title===item.id?old?.title||item.title:item.title,cover:item.cover||old?.cover,customCover:old?.customCover||item.customCover||archived?.customCover,bgm:old?.bgm?.url?old.bgm:item.bgm,sources:old?.sources||item.sources,state:m.state==='abandoned'||m.item?.state==='abandoned'?'abandoned':'completed',stateOrigin:'manual',relatedFrom:[],addedAt:old?.addedAt||Date.now()});delete exclusions[item.id];await chrome.storage.local.set({[key]:saved,syncExclusions:exclusions});}
        else if(m.done===false){exclusions[item.id]=true;await chrome.storage.local.set({syncExclusions:exclusions});await chrome.storage.local.remove(key);}else throw new Error('无效操作');});
      await logEvent('record',`${item.id}：${m.done?(saved.state==='abandoned'?'标记抛弃':'标记完成'):'撤销标记'}。`);
      const linked=await DLV.reconcile(m.done===true&&Array.isArray(m.item?.variants)&&m.item?.metadataAt?saved:undefined);
      if(m.done){await enqueue([item.id]);void runJob();}const current=await get(DLM.prefix+item.id);return {item:current,webOnly:m.done===true&&!current,canonicalId:linked.converted?.find(x=>x.from===item.id)?.to||'',linked};
    }
    if(m.type==='import'&&internal){
      await requireAuth();const items=DLM.backup(m.backup),added=[];let existingIds=[];
      await serial(async()=>{const all=await chrome.storage.local.get(null),updates={};existingIds=Object.keys(all).filter(k=>k.startsWith(DLM.prefix));for(const item of items)if(!all[DLM.prefix+item.id]&&!updates[DLM.prefix+item.id]){updates[DLM.prefix+item.id]=item;added.push(item.id);}await chrome.storage.local.set(updates);});
      await DLV.reconcile();const after=await chrome.storage.local.get(null);const kept=Object.keys(after).filter(k=>k.startsWith(DLM.prefix)&&!existingIds.includes(k)).length;await logEvent('import',`导入新增 ${kept} 部实际收录作品；旧版自动关联记录仅用于网页标记。`);await enqueue(added);void runJob();return {added:kept};
    }
    if(m.type==='linkBgm'&&internal){
      await requireAuth();if(!DLM.validId(m.id))throw new Error('编号无效');
      const url=DLM.bgmURL(m.url);if(m.mode==='linked'&&!url)throw new Error('请输入 https://bgm.tv/subject/数字 形式的条目链接');
      if(!['linked','absent','unknown'].includes(m.mode))throw new Error('状态无效');
      await patch(m.id,old=>({...old,ratingEvidence:Object.fromEntries(Object.entries(old.ratingEvidence||{}).filter(([site])=>site!=='bgm')),bgm:DLM.bgm({status:m.mode,url:m.mode==='linked'?url:'',manual:m.mode!=='unknown',checkedAt:0})}));
      await logEvent('bgm',`${m.id}：${m.mode==='linked'?'保存 Bangumi 关联':m.mode==='absent'?'确认未收录 Bangumi':'重新自动匹配 Bangumi'}。`);
      if(m.mode!=='absent'){await enqueue([m.id]);void runJob();}return {};
    }
    if(m.type==='capture'&&!internal){
      const p=DLM.productURL(s.url);if(!p||p.id!==m.item?.id)throw new Error('资料来源不匹配');
      await requireAuth();const item=DLM.record(m.item);
      await patch(item.id,old=>({...old,...item,ratingEvidence:{...old.ratingEvidence,...item.ratingEvidence},state:old.state,stateOrigin:old.stateOrigin,sources:old.sources,customCover:old.customCover,addedAt:old.addedAt,completedAt:old.completedAt,bgm:old.bgm,relatedFrom:old.relatedFrom}));
      const linked=await DLV.reconcile(item);if(linked.added.length)void runJob();return {linked};
    }
    throw new Error('不支持的请求');
  })().then(result=>reply({ok:true,...result}),e=>reply({ok:false,error:e.message}));return true;
});
