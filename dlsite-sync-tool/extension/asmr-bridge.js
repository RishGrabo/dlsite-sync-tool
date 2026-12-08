/* Metadata-only bridge. The site's token stays in this tab and is never sent to the extension worker. */
(() => {
  const endpoints={latest:'https://api.asmr-200.com',original:'https://api.asmr.one','mirror-100':'https://api.asmr-100.com','mirror-200':'https://api.asmr-200.com','mirror-300':'https://api.asmr-300.com'};
  function stored(key){const value=localStorage.getItem(key)||'';return value.startsWith('__q_strn|')?value.slice(9):value;}
  async function api(path){
    const token=stored('jwt-token');if(!token||token.length>12000)throw new Error('请先在 ASMR.one 登录，再重试同步');
    const endpoint=endpoints[stored('apiUrlKey')]||endpoints.latest;
    const r=await fetch(endpoint+path,{method:'GET',headers:{Authorization:'Bearer '+token},credentials:'omit',signal:AbortSignal.timeout(15000)});
    if(r.status===401||r.status===403)throw new Error('ASMR.one 登录已过期，请重新登录');
    if(!r.ok)throw new Error('ASMR.one 资料接口暂时不可用（'+r.status+'）');
    const json=await r.json();if(json.error)throw new Error('ASMR.one 未返回所需收藏资料');return json;
  }
  function work(row){
    const data=row.work||row;let link=typeof data.source_url==='string'?data.source_url.replace(/^http:/,'https:'):'';
    const p=DLM.productURL(link),id=typeof data.source_id==='string'?data.source_id.toUpperCase():'';
    // Never infer RJ from internal numeric IDs: this site also has non-DLsite sources.
    const candidates=p?[p]:DLM.validId(id)?[{id,url:DLM.defaultURL(id)}]:[];
    const numeric=String(data.id||row.work_id||'');
    if(!/^\d+$/.test(numeric))throw new Error('ASMR.one 返回了无法识别的作品编号');
    return {key:'asmr:'+numeric,site:'asmr',url:'https://asmr.one/work/'+numeric,title:DLM.str(data.title)||id||numeric,candidates,ageEvidence:DLM.asmrAge(data),progress:row.progress||data.progress||''};
  }
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(s.id!==chrome.runtime.id||m?.target!=='asmr')return;
    (async()=>{
      if(m.op==='identity'){const data=await api('/api/auth/me');if(data.user?.loggedIn===false||!data.user?.name)throw new Error('请先在 ASMR.one 登录');return {name:DLM.str(data.user.name,100)};}
      if(m.op==='completed'){
        const page=Number(m.page);if(!Number.isInteger(page)||page<1||page>10000)throw new Error('分页参数无效');
        const data=await api('/api/review?order=updated_at&sort=desc&page='+page+'&filter=listened');
        if(!Array.isArray(data.works)||!data.pagination)throw new Error('ASMR.one 收藏接口结构已变化');
        const rows=data.works.filter(x=>(x.progress||x.work?.progress)==='listened').map(work);
        if(data.works.length&&rows.length!==data.works.length)throw new Error('返回结果并非全部为已听完，为避免误标已暂停');
        const total=Number(data.pagination.totalCount),size=Number(data.pagination.pageSize),current=Number(data.pagination.currentPage||page);
        if(!Number.isFinite(total)||!Number.isFinite(size)||size<=0||current!==page)throw new Error('ASMR.one 收藏分页无法确认');
        return {items:rows,next:current*size<total?page+1:0,total};
      }
      throw new Error('不支持的 ASMR.one 读取操作');
    })().then(result=>reply({ok:true,...result}),e=>reply({ok:false,error:e.message}));return true;
  });
})();
