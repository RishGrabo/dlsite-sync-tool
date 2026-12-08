/* All writes require a user-selected directory and verified current installation. */
globalThis.DLF = (() => {
  let database;
  function db(){return database||(database=new Promise((resolve,reject)=>{const req=indexedDB.open('dlsite-local-updater',1);req.onupgradeneeded=()=>req.result.createObjectStore('state');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);}));}
  async function stored(key,value){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('state',arguments.length===1?'readonly':'readwrite');const s=tx.objectStore('state'),r=arguments.length===1?s.get(key):s.put(value,key);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('无法保存更新备份'));});}
  async function file(root,path,create=false){if(!DLU.safePath(path)&&path!=='dlsite-update-probe.json')throw Error('非法文件路径');const parts=path.split('/');let d=root;for(const part of parts.slice(0,-1))d=await d.getDirectoryHandle(part,{create});return d.getFileHandle(parts.at(-1),{create});}
  async function read(root,path){try{return new Uint8Array(await (await (await file(root,path)).getFile()).arrayBuffer());}catch(e){if(e.name==='NotFoundError')return null;throw e;}}
  async function write(root,path,bytes){const handle=await file(root,path,true),stream=await handle.createWritable();try{await stream.write(bytes);await stream.close();}catch(e){await stream.abort().catch(()=>{});throw e;}}
  async function remove(root,path){const parts=path.split('/');let d=root;try{for(const part of parts.slice(0,-1))d=await d.getDirectoryHandle(part);await d.removeEntry(parts.at(-1));}catch(e){if(e.name!=='NotFoundError')throw e;}}
  async function probeDirectory(root){
    const token=crypto.randomUUID();if(await read(root,'dlsite-update-probe.json'))throw Error('发现遗留目录验证文件，请确认没有另一窗口正在更新');
    try{await write(root,'dlsite-update-probe.json',new TextEncoder().encode(JSON.stringify({token})));const r=await fetch(chrome.runtime.getURL('dlsite-update-probe.json')+'?t='+token,{cache:'no-store'});if(!r.ok||(await r.json()).token!==token)throw Error('此文件夹不是当前扩展加载的目录');}
    catch(e){throw Error('无法确认当前安装目录：'+e.message);}finally{await remove(root,'dlsite-update-probe.json');}
  }
  async function verify(root,probe=true){
    const bytes=await read(root,'manifest.json');if(!bytes)throw Error('此文件夹没有 manifest.json，请选择扩展管理页显示的加载目录');
    const m=JSON.parse(new TextDecoder().decode(bytes)),installed=chrome.runtime.getManifest();
    if(m.name!==installed.name||m.version!==installed.version||m.background?.service_worker!=='background.js')throw Error('所选文件夹与当前运行版本不一致');
    if(probe)await probeDirectory(root);
    return m;
  }
  async function permission(root){if(await root.queryPermission({mode:'readwrite'})==='granted')return;const state=await root.requestPermission({mode:'readwrite'});if(state!=='granted')throw Error('需要允许读写原安装文件夹才能在线更新；也可以下载 ZIP 手动覆盖');}
  async function choose(){if(!globalThis.showDirectoryPicker)throw Error('当前浏览器不支持文件夹授权，请使用最新版 Chrome / Edge 大窗口，或下载 ZIP');const root=await showDirectoryPicker({id:'dlsite-installation',mode:'readwrite'});await verify(root);await stored('directory',root);return root;}
  async function restore(root,journal){
    // Restore manifest last; never touch user-created or unrelated files.
    const rows=[...journal.originals.filter(x=>x.path!=='manifest.json'),...journal.originals.filter(x=>x.path==='manifest.json')];
    for(const row of rows){if(!DLU.safePath(row.path))throw Error('恢复清单路径无效');if(row.bytes===null)await remove(root,row.path);else await write(root,row.path,row.bytes);}
  }
  async function apply(root,pack,progress=()=>{}){
    return navigator.locks.request('dlsite-extension-update',{ifAvailable:true},async lock=>{
      if(!lock)throw Error('另一个窗口正在更新，请稍后再试');
      const pending=await stored('journal');if(pending?.phase==='writing')throw Error('发现未完成的更新，请先恢复上次版本');
      await verify(root);const old=chrome.runtime.getManifest();if(DLU.compare(pack.version,old.version)<=0)throw Error('只允许升级到更新版本');
      if(pack.manifest.key!==old.key)throw Error('更新包试图改变扩展身份，已停止');
      const originals=[];for(const name of pack.files.keys())originals.push({path:name,bytes:await read(root,name)});
      const journal={phase:'writing',from:old.version,to:pack.version,at:Date.now(),originals};await stored('journal',journal);
      const names=[...pack.files.keys()].filter(x=>x!=='manifest.json').concat('manifest.json');
      try{
        for(let i=0;i<names.length;i++){progress(i+1,names.length);await write(root,names[i],pack.files.get(names[i]));}
        for(const name of names){const disk=await read(root,name),expected=pack.files.get(name);if(!disk||disk.length!==expected.length||disk.some((v,i)=>v!==expected[i]))throw Error('写入后校验失败：'+name);}
        await stored('journal',{...journal,phase:'complete'});return {from:old.version,to:pack.version};
      }catch(error){try{await restore(root,journal);await stored('journal',{...journal,phase:'restored'});}catch(recovery){throw Error('更新中断，自动恢复未完成。请保留此文件夹，点击恢复上次版本或用旧 ZIP 覆盖。原因：'+recovery.message);}throw Error('更新失败，已恢复原程序：'+error.message);}
    });
  }
  async function rollback(root){return navigator.locks.request('dlsite-extension-update',{ifAvailable:true},async lock=>{if(!lock)throw Error('另一个窗口正在更新');const journal=await stored('journal');if(!journal?.originals?.length||journal.phase==='restored')throw Error('没有可恢复的程序备份');await probeDirectory(root);await restore(root,journal);await stored('journal',{...journal,phase:'restored'});return journal.from;});}
  return {stored,permission,choose,verify,apply,rollback};
})();
