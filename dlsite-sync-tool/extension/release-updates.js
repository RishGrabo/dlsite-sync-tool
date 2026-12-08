/* Checks are independent of source-site login. No remote code executes here. */
globalThis.DLR = (() => {
  let running;
  const current=()=>chrome.runtime.getManifest().version;
  async function config(){const bundled=await fetch(chrome.runtime.getURL('release-config.json')).then(r=>r.json());const saved=await chrome.storage.local.get('releaseRepository');return {repository:saved.releaseRepository||bundled.repository||''};}
  async function status(){const c=await config(),data=await chrome.storage.local.get('releaseStatus');const state=data.releaseStatus?.repository===c.repository?data.releaseStatus:{};return {...state,...c,current:current(),available:Boolean(state.version&&DLU.compare(state.version,current())>0)};}
  async function badge(state){await chrome.action.setBadgeText({text:state.available?'↑':''});if(state.available)await chrome.action.setBadgeBackgroundColor({color:'#d65b85'});}
  async function check(force=false){
    if(running)return running;
    running=(async()=>{
      const before=await status();if(!before.repository){await badge({available:false});return before;}
      if(!force&&before.checkedAt>Date.now()-3600000){await badge(before);return before;}
      const repo=DLU.repository(before.repository);let next;
      try{
        const headers={Accept:'application/vnd.github+json'};if(before.etag)headers['If-None-Match']=before.etag;
        const response=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{headers,credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
        if(response.status===304)next={...before,checkedAt:Date.now(),error:''};
        else {if(!response.ok)throw Error(response.status===404?'仓库尚未发布正式 Release，或仓库不可访问':response.status===403||response.status===429?'GitHub 暂时限制请求，请稍后重试':'GitHub 请求失败（'+response.status+'）');const body=await response.text();if(body.length>300000)throw Error('发布信息过大');next={...DLU.release(JSON.parse(body),repo,current()),checkedAt:Date.now(),etag:response.headers.get('etag')||'',error:''};}
      }catch(error){next={...before,repository:repo,checkedAt:Date.now(),error:String(error.message).slice(0,300)};}
      if((await config()).repository!==repo)return status();
      await chrome.storage.local.set({releaseStatus:next});await badge(next);return {...next,current:current()};
    })().finally(()=>{running=null;});return running;
  }
  async function init(){if(!await chrome.alarms.get('releaseCheck'))await chrome.alarms.create('releaseCheck',{delayInMinutes:2,periodInMinutes:60});await check();}
  async function handle(m){
    if(m.type==='releaseStatus')return {release:await status()};
    if(m.type==='releaseCheck')return {release:await check(true)};
    if(m.type==='releaseRepository'){
      const repo=m.value?DLU.repository(m.value):'';await chrome.storage.local.set({releaseRepository:repo,releaseStatus:{}});await badge({available:false});return {release:await status()};
    }
    if(m.type==='releaseBundle'){
      const state=await status();if(!state.available||!state.assetURL)throw Error('没有可安装的新版，请先检查更新');
      const response=await fetch(state.assetURL,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(60000)});
      if(!response.ok)throw Error('更新包下载失败（'+response.status+'）');
      const final=new URL(response.url);if(final.protocol!=='https:'||!['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(final.hostname))throw Error('更新包重定向地址无效');
      const reader=response.body.getReader();let size=0;const chunks=[];
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>DLU.maxBytes){await reader.cancel();throw Error('更新包超出大小限制');}chunks.push(value);}
      if(size!==state.assetSize)throw Error('更新包大小与发布信息不符，请重新检查更新');
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      if((await config()).repository!==state.repository)throw Error('更新来源已变更，请重试');
      return {bundle:JSON.parse(new TextDecoder().decode(bytes)),release:state};
    }
    throw Error('未知更新操作');
  }
  return {init,check,handle};
})();
