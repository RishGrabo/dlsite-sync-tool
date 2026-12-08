/* Import completed metadata into the local DLsite library; never mutate either source account. */
globalThis.DLS=(()=>{
  const categories=['game','music','book','anime','real'];let running=null,searchTabId=null;
  const defaults={bgmEnabled:true,asmrEnabled:true,bgmUser:'',automatic:true};
  const settings=async()=>({...defaults,...await get('sourceSettings')});
  async function asmr(op,extra={}){
    const tabs=await chrome.tabs.query({url:['https://asmr.one/*','https://www.asmr.one/*']});
    if(!tabs.length)throw new Error('请在当前浏览器打开 ASMR.one 并登录，保持一个标签页开启后重试');
    let last;
    for(const tab of tabs){try{const r=await chrome.tabs.sendMessage(tab.id,{target:'asmr',op,...extra});if(!r?.ok)throw new Error(r?.error||'请刷新 ASMR.one 页面');return r;}catch(e){last=e;}}
    throw new Error(last?.message?.includes('Receiving end')?'请刷新 ASMR.one 标签页，让新版连接器生效':last?.message||'ASMR.one 无法连接');
  }
  async function pending(row,reason,candidates=[]){
    await serial(async()=>{const reviews=await get('sourceReviews')||{},seen=await get('sourceSeen')||{};if(['ignored','matched'].includes(seen[row.key]?.status))return;reviews[row.key]={...row,reason,candidates,status:'pending',at:reviews[row.key]?.at||Date.now()};seen[row.key]={status:'pending',at:Date.now()};await chrome.storage.local.set({sourceReviews:reviews,sourceSeen:seen});});
  }
  async function merge(row,candidates,force=false){
    let result={added:0,preserved:0,ids:[]};
    await serial(async()=>{
      const exclusions=await get('syncExclusions')||{},updates={},seen=await get('sourceSeen')||{};
      if(!force&&seen[row.key]?.status==='ignored')return;
      for(const candidate of candidates){
        if(!DLM.validId(candidate.id))throw new Error('DLsite 编号无效');
        const key=DLM.prefix+candidate.id,old=await get(key);
        if(exclusions[candidate.id]&&!force){result.preserved++;continue;}
        if(force)delete exclusions[candidate.id];
        const source={site:row.site,key:row.key,url:row.url,at:Date.now()};
        let bgm=row.site==='bgm'&&!old?.bgm?.url?DLM.bgm({url:row.url,manual:force}):old?.bgm;
        if(row.site==='bgm'&&bgm?.url===DLM.bgmURL(row.url)&&row.ageEvidence)bgm=DLM.bgm({...bgm,ageEvidence:row.ageEvidence});
        const base=old?DLM.record(old):{id:candidate.id,url:candidate.url,title:row.originalTitle||row.title,addedAt:Date.now(),completedAt:Date.now()};
        const state=old?.state==='abandoned'&&!force?'abandoned':'completed';
        updates[key]=DLM.record({...base,ratingEvidence:{...base.ratingEvidence,...(row.site==='asmr'?DLM.ageEvidence({asmr:row.ageEvidence}):{})},state,stateOrigin:force?'manual':old?.stateOrigin==='related'?'sync':old?.stateOrigin||'sync',relatedFrom:[],bgm,sources:[...(old?.sources||[]).filter(x=>x.key!==source.key),source]});
        if(old)result.preserved++;else result.added++;result.ids.push(candidate.id);
      }
      seen[row.key]={status:'matched',ids:result.ids,at:Date.now()};updates.sourceSeen=seen;updates.syncExclusions=exclusions;await chrome.storage.local.set(updates);
    });
    if(result.ids.length){await DLV.reconcile();await enqueue(result.ids);}
    return result;
  }
  async function refreshAsmrRating(row){
    const evidence=DLM.ageEvidence({asmr:row.ageEvidence});if(!evidence.asmr)return;
    await serial(async()=>{const all=await chrome.storage.local.get(null),updates={};
      for(const [key,value] of Object.entries(all)){if(!key.startsWith(DLM.prefix)||!value.sources?.some(x=>x.site==='asmr'&&x.key===row.key))continue;
        const base=DLM.record(value);updates[key]=DLM.record({...base,ratingEvidence:{...base.ratingEvidence,...evidence}});
      }if(Object.keys(updates).length)await chrome.storage.local.set(updates);
    });
  }
  async function start(options={}){
    const a=await requireAuth(),s=await settings();
    if(options.automatic&&!s.automatic)return {queued:0};
    const previous=await get('sourceJob');
    if(previous?.tasks?.length&&!previous.finishedAt){if(previous.paused&&options.automatic)return {queued:previous.tasks.length};await chrome.storage.local.set({sourceJob:{...previous,paused:false,message:'继续读取已完成收藏'}});}
    else{
      const username=s.bgmUser||a.bgm.username||'';if(s.bgmEnabled&&!/^[a-zA-Z0-9_-]+$/.test(username))throw new Error('无法识别当前 Bangumi 用户，请在收藏同步中填写自己的用户名 / ID');
      const origin=['https://bgm.tv','https://bangumi.tv','https://chii.in'].includes(a.bgm.origin)?a.bgm.origin:'https://bgm.tv';
      const tasks=[];if(s.bgmEnabled)for(const category of categories)tasks.push({kind:'bgmList',url:`${origin}/${category}/list/${username}/collect?page=1`,user:username});
      if(s.asmrEnabled)tasks.push({kind:'asmrList',page:1});
      await chrome.storage.local.set({sourceJob:{tasks,paused:false,done:0,added:0,preserved:0,review:0,errors:0,startedAt:Date.now(),message:'开始读取已完成收藏',username}});
      await logEvent('source','开始从 Bangumi / ASMR.one 读取已完成记录。');
    }
    await chrome.alarms.create('sourceContinue',{delayInMinutes:.5,periodInMinutes:.5});void run();return {queued:(await get('sourceJob'))?.tasks?.length||0};
  }
  async function task(work){
    if(work.kind==='bgmList'){
      const result=await parser('collection',await page(work.url));const seen=await get('sourceSeen')||{};
      const tasks=result.items.map(row=>({...row,key:'bgm:'+work.user+':'+row.key.split(':').pop()})).filter(row=>!seen[row.key]).map(row=>({kind:'bgmSubject',row,origin:new URL(work.url).origin}));
      if(result.next)tasks.push({...work,url:result.next});return {tasks};
    }
    if(work.kind==='bgmSubject'){
      let result;
      try{result=await parser('sourceSubject',await page(work.row.url.replace('https://bgm.tv',work.origin)));}
      catch(e){await pending(work.row,'无法读取条目资料：'+e.message);return {review:1,errors:1};}
      if(result.candidates.length!==1){await pending({...work.row,ageEvidence:result.ageEvidence},result.candidates.length?'找到多个 DLsite 编号，请确认对应版本':'条目资料中没有明确的 DLsite 链接或编号',result.candidates);return {review:1};}
      return merge({...work.row,ageEvidence:result.ageEvidence},result.candidates);
    }
    if(work.kind==='asmrList'){
      const identity=await asmr('identity');if(work.account&&work.account!==identity.name)throw new Error('ASMR.one 登录账号发生变化，请重新开始同步');
      const result=await asmr('completed',{page:work.page});
      await chrome.storage.local.set({asmrStatus:{state:'signedIn',name:identity.name,checkedAt:Date.now()}});
      const seen=await get('sourceSeen')||{};let added=0,preserved=0,review=0;
      for(const raw of result.items){const row={...raw,key:'asmr:'+encodeURIComponent(identity.name)+':'+raw.key.split(':').pop()};if(seen[row.key]){if(seen[row.key].status==='matched')await refreshAsmrRating(row);continue;}
        if(row.candidates?.length===1){const r=await merge(row,row.candidates);added+=r.added;preserved+=r.preserved;}
        else{await pending(row,'ASMR.one 作品资料未提供明确的 DLsite 来源链接或编号');review++;}}
      return {added,preserved,review,tasks:result.next?[{kind:'asmrList',page:result.next,account:identity.name}]:[]};
    }
    throw new Error('未知同步任务');
  }
  async function run(){
    if(running)return running;
    running=(async()=>{
      const start=Date.now();
      try{await requireAuth();}catch(e){const j=await get('sourceJob');if(j)await chrome.storage.local.set({sourceJob:{...j,paused:true,message:e.message}});return;}
      while(Date.now()-start<18000){
        const job=await get('sourceJob');if(!job||job.paused)return;
        if(!job.tasks.length){await chrome.storage.local.set({sourceJob:{...job,finishedAt:Date.now(),message:`本轮结束：新增 ${job.added} 部，保留 ${job.preserved} 部，待确认 ${job.review} 条，失败 ${job.errors} 项`}});await chrome.alarms.clear('sourceContinue');await logEvent('source',`收藏同步结束：新增 ${job.added} 部，待确认 ${job.review} 条，失败 ${job.errors} 项。`);void runJob();return;}
        const current=job.tasks[0];let result={};
        await chrome.storage.local.set({sourceJob:{...job,message:current.kind==='bgmList'?'读取 Bangumi 已完成列表':current.kind==='asmrList'?`读取 ASMR.one 已听完第 ${current.page} 页`:'核对 '+current.row.title}});
        try{result=await task(current);}catch(e){result={errors:1};await logEvent('sourceError',e.message);if(current.kind==='asmrList')await chrome.storage.local.set({asmrStatus:{state:'unknown',message:e.message,checkedAt:Date.now()}});}
        await serial(async()=>{const latest=await get('sourceJob');if(!latest)return;latest.tasks.shift();latest.tasks.push(...(result.tasks||[]));latest.done++;for(const key of ['added','preserved','review','errors'])latest[key]+=result[key]||0;await chrome.storage.local.set({sourceJob:latest});});
      }
    })().catch(async e=>{await logEvent('sourceError','收藏同步中断：'+e.message);}).finally(()=>{running=null;});return running;
  }
  async function resolve(m){
    await requireAuth();const reviews=await get('sourceReviews')||{},row=reviews[m.key];if(!row||row.status!=='pending')throw new Error('这条记录已经处理，请刷新');
    if(m.action==='ignore'){
      await serial(async()=>{const seen=await get('sourceSeen')||{},r=await get('sourceReviews')||{};seen[m.key]={status:'ignored',at:Date.now()};r[m.key]={...r[m.key],status:'ignored'};await chrome.storage.local.set({sourceSeen:seen,sourceReviews:r});});return {};
    }
    if(m.action==='retry'){
      if(row.site!=='bgm')throw new Error('ASMR.one 请重新运行收藏同步');
      const result=await parser('sourceSubject',await page(row.url));await pending(row,result.candidates.length===1?'已找到明确编号，请确认保存':result.candidates.length?'找到多个候选，请选择':'仍未找到明确的 DLsite 链接或编号',result.candidates);return {};
    }
    const inputs=String(m.value||'').split(/[\s,，;；]+/).filter(Boolean);
    if(!inputs.length||inputs.length>20)throw new Error('请输入 1–20 个 DLsite 链接或编号');
    const candidates=inputs.map(value=>{const p=DLM.productURL(value);const id=p?.id||value.toUpperCase();if(!DLM.validId(id))throw new Error('请使用 DLsite 作品链接或 RJ / BJ / VJ 编号');return {id,url:p?.url||DLM.defaultURL(id)};});
    await merge(row,candidates,true);
    await serial(async()=>{const current=await get('sourceReviews')||{};current[m.key]={...current[m.key],status:'matched'};await chrome.storage.local.set({sourceReviews:current});});
    await logEvent('source',`人工关联 ${row.title} → ${candidates.map(x=>x.id).join('、')}`);void runJob();return {};
  }
  async function bulkSkipBgm(undo=false){
    await requireAuth();
    const result=await serial(async()=>{
      const reviews=await get('sourceReviews')||{},seen=await get('sourceSeen')||{},batch=await get('sourceBulkSkip');
      let count=0;
      if(undo){
        if(!batch)return {count:0};
        for(const key of batch.keys||[]){const row=reviews[key];if(row?.site!=='bgm'||row.status!=='ignored'||row.bulkSkipToken!==batch.token)continue;
          const {bulkSkipToken,...rest}=row;reviews[key]={...rest,status:'pending'};seen[key]={status:'pending',at:Date.now()};count++;
        }
        await chrome.storage.local.set({sourceReviews:reviews,sourceSeen:seen,sourceBulkSkip:null});
      }else{
        const keys=Object.keys(reviews).filter(key=>reviews[key].site==='bgm'&&reviews[key].status==='pending');
        if(!keys.length)return {count:0};
        const token=crypto.randomUUID();
        for(const key of keys){reviews[key]={...reviews[key],status:'ignored',bulkSkipToken:token};seen[key]={status:'ignored',at:Date.now()};}
        count=keys.length;await chrome.storage.local.set({sourceReviews:reviews,sourceSeen:seen,sourceBulkSkip:{token,keys,at:Date.now()}});
      }
      return {count};
    });
    if(result.count)await logEvent('source',`${undo?'已恢复':'已批量跳过'} ${result.count} 条 Bangumi 待确认记录；ASMR.one 队列保持不变。`);
    return result;
  }
  async function google(key){const row=(await get('sourceReviews'))?.[key];if(!row)throw new Error('待确认记录不存在');const url=DLM.googleURL(row.originalTitle||row.title);try{if(searchTabId){await chrome.tabs.update(searchTabId,{url,active:true});return {};}}catch{}const tab=await chrome.tabs.create({url,active:true});searchTabId=tab.id;return {};}
  async function handle(m){
    if(m.type==='sourceStart')return start();
    if(m.type==='sourcePause'){const j=await get('sourceJob');if(j)await chrome.storage.local.set({sourceJob:{...j,paused:true,message:'已暂停收藏同步；当前请求结束后停止'}});return {};}
    if(m.type==='sourceSettings'){const raw=m.value||{};const value={bgmEnabled:raw.bgmEnabled===true,asmrEnabled:raw.asmrEnabled===true,automatic:raw.automatic===true,bgmUser:DLM.str(raw.bgmUser,80).trim()};if(value.bgmUser&&!/^[a-zA-Z0-9_-]+$/.test(value.bgmUser))throw new Error('Bangumi 用户名格式无效');await chrome.storage.local.set({sourceSettings:value});return {};}
    if(m.type==='sourceResolve')return resolve(m);
    if(m.type==='sourceSkipBgm')return bulkSkipBgm();
    if(m.type==='sourceUndoSkipBgm')return bulkSkipBgm(true);
    if(m.type==='sourceGoogle')return google(m.key);
    throw new Error('未知收藏同步操作');
  }
  return {start,run,handle};
})();
