(() => {
  const $=id=>document.getElementById(id);let pending=[],currentKey='',index=0,loaded=false,bulkBusy=false;
  const send=async m=>{const r=await chrome.runtime.sendMessage(m);if(!r?.ok)throw new Error(r?.error||'操作失败');return r;};
  const text=(id,value)=>{$(id).textContent=value;};
  async function refresh(){
    const data=await chrome.storage.local.get(['sourceSettings','sourceReviews','sourceJob','asmrStatus','sourceBulkSkip']);const s={bgmEnabled:true,asmrEnabled:true,automatic:true,bgmUser:'',...data.sourceSettings};
    if(!loaded){$('source-bgm').checked=s.bgmEnabled;$('source-asmr').checked=s.asmrEnabled;$('source-auto').checked=s.automatic;$('source-user').value=s.bgmUser;loaded=true;}
    pending=Object.values(data.sourceReviews||{}).filter(x=>x.status==='pending').sort((a,b)=>a.at-b.at);
    text('review-count',pending.length?`· ${pending.length} 待确认`:'');
    const bgmCount=pending.filter(x=>x.site==='bgm').length;
    for(const id of ['source-skip-bgm','review-skip-bgm']){text(id,`一键跳过全部 Bangumi 待确认（${bgmCount}）`);$(id).disabled=bulkBusy||!bgmCount;}
    const canUndo=(data.sourceBulkSkip?.keys||[]).some(key=>data.sourceReviews?.[key]?.status==='ignored'&&data.sourceReviews[key].bulkSkipToken===data.sourceBulkSkip.token);
    $('source-undo-skip-bgm').hidden=!canUndo;$('source-undo-skip-bgm').disabled=bulkBusy;
    if($('review-dialog').open&&currentKey&&!pending.some(x=>x.key===currentKey)){$('review-dialog').close();currentKey='';}

    const j=data.sourceJob;text('source-job',j?`${j.finishedAt?'本轮读取完成 · 当前待确认 '+pending.length+' 条':j.message} · 已处理 ${j.done} 项 · 还有 ${j.tasks.length} 项`:'尚未开始导入已完成收藏');
    const a=data.asmrStatus;text('source-asmr-state',a?.state==='signedIn'?`ASMR.one 已连接：${a.name}`:a?.message||'ASMR.one：等待连接已登录标签页');
    $('source-pending').replaceChildren();
    if(pending.length){const h=document.createElement('h3');h.textContent=`待确认 ${pending.length} 条`;$('source-pending').append(h);for(const row of pending.slice(0,100)){const line=document.createElement('div');line.className='pending-row';const info=document.createElement('div');const title=document.createElement('strong');title.textContent=row.title;const reason=document.createElement('p');reason.textContent=(row.site==='bgm'?'Bangumi':'ASMR.one')+' · '+row.reason;info.append(title,reason);const button=document.createElement('button');button.textContent='核对';button.onclick=()=>showReview(row.key,true);line.append(info,button);$('source-pending').append(line);}}
    $('review-start').disabled=!pending.length;
  }
  function row(){return pending.find(x=>x.key===currentKey);}
  async function showReview(key,google){
    const item=pending.find(x=>x.key===key);if(!item)return;
    currentKey=key;index=pending.indexOf(item);text('review-progress',`${index+1} / ${pending.length} · ${item.site==='bgm'?'BANGUMI':'ASMR.ONE'}`);text('review-name',item.title);text('review-reason',item.reason);text('review-feedback','');$('review-origin').href=item.url;$('review-value').value=item.candidates?.length===1?item.candidates[0].url:'';$('review-retry').hidden=item.site!=='bgm';$('review-skip-bgm').hidden=item.site!=='bgm';$('review-candidates').replaceChildren();
    for(const candidate of item.candidates||[]){const line=document.createElement('div');line.className='candidate';const link=document.createElement('a');link.href=candidate.url;link.textContent=candidate.id+' ↗';link.target='_blank';link.rel='noopener noreferrer';const choose=document.createElement('button');choose.textContent='选择';choose.onclick=()=>{$('review-value').value=candidate.url;};line.append(link,choose);$('review-candidates').append(line);}
    if(!$('review-dialog').open)$('review-dialog').showModal();
    if(google)try{await send({type:'sourceGoogle',key});}catch(e){text('review-feedback',e.message);}
  }
  async function next(){await refresh();if(!pending.length){$('review-dialog').close();text('source-feedback','这一轮待确认记录已处理完。');return;}await showReview(pending[Math.min(index,pending.length-1)].key,$('review-auto-google').checked);}
  $('source-open').onclick=async()=>{loaded=false;await refresh();$('source-dialog').showModal();};
  $('support-open').onclick=()=>$('support-dialog').showModal();
  $('source-settings').onsubmit=async e=>{e.preventDefault();try{await send({type:'sourceSettings',value:{bgmEnabled:$('source-bgm').checked,asmrEnabled:$('source-asmr').checked,automatic:$('source-auto').checked,bgmUser:$('source-user').value.trim()}});text('source-feedback','来源设置已保存。');}catch(error){text('source-feedback',error.message);}};
  $('source-start').onclick=async()=>{const b=$('source-start');b.disabled=true;try{await send({type:'sourceStart'});text('source-feedback','读取已开始；可关闭管理窗口，后台会分批继续。');await refresh();}catch(e){text('source-feedback',e.message);}finally{b.disabled=false;}};
  $('source-pause').onclick=async()=>{try{await send({type:'sourcePause'});await refresh();}catch(e){text('source-feedback',e.message);}};
  $('review-start').onclick=()=>{if(pending[0])void showReview(pending[0].key,true);};
  $('review-google').onclick=async()=>{try{await send({type:'sourceGoogle',key:currentKey});}catch(e){text('review-feedback',e.message);}};
  $('review-form').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{await send({type:'sourceResolve',key:currentKey,action:'match',value:$('review-value').value});await next();}catch(error){text('review-feedback',error.message);}finally{e.submitter.disabled=false;}};
  async function bulkSkip(undo=false){
    if(bulkBusy)return;bulkBusy=true;
    for(const id of ['source-skip-bgm','review-skip-bgm','source-undo-skip-bgm'])$(id).disabled=true;
    try{const result=await send({type:undo?'sourceUndoSkipBgm':'sourceSkipBgm'});
      if($('review-dialog').open)$('review-dialog').close();currentKey='';
      if(!$('source-dialog').open)$('source-dialog').showModal();
      text('source-feedback',`${undo?'已恢复':'已跳过'} ${result.count} 条 Bangumi 待确认。ASMR.one 待确认保留；不会自动打开下一条。`);
    }catch(e){text($('review-dialog').open?'review-feedback':'source-feedback',e.message);}
    finally{bulkBusy=false;await refresh();}
  }
  $('source-skip-bgm').onclick=()=>bulkSkip();$('review-skip-bgm').onclick=()=>bulkSkip();$('source-undo-skip-bgm').onclick=()=>bulkSkip(true);
  $('review-ignore').onclick=async()=>{try{await send({type:'sourceResolve',key:currentKey,action:'ignore'});await next();}catch(e){text('review-feedback',e.message);}};
  $('review-later').onclick=()=>{if(pending.length)void showReview(pending[(index+1)%pending.length].key,$('review-auto-google').checked);};
  $('review-retry').onclick=async()=>{const b=$('review-retry');b.disabled=true;try{await send({type:'sourceResolve',key:currentKey,action:'retry'});await refresh();await showReview(currentKey,false);}catch(e){text('review-feedback',e.message);}finally{b.disabled=false;}};
  let timer;chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&['sourceReviews','sourceJob','sourceSettings','asmrStatus','sourceBulkSkip'].some(k=>changes[k])){clearTimeout(timer);timer=setTimeout(()=>refresh().catch(()=>{}),100);}});
  void refresh().catch(e=>text('source-feedback',e.message));
})();
