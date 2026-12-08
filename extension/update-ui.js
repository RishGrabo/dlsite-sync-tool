(() => {
 const $=id=>document.getElementById(id);let root,busy=false,state;
 const send=async m=>{const r=await chrome.runtime.sendMessage(m);if(!r?.ok)throw Error(r?.error||'更新服务未响应');return r;};
 const message=text=>$('operation-state').textContent=text;
 function busyState(value){busy=value;for(const id of ['choose-directory','check','repository','restore','install'])$(id).disabled=value;document.querySelector('#repository-form button').disabled=value;$('install').disabled=value||!state?.available;}
 async function render(){state=(await send({type:'releaseStatus'})).release;$('current-version').textContent=state.current;
   if(document.activeElement!==$('repository'))$('repository').value=state.repository?'https://github.com/'+state.repository:'';
   const repo=$('repository-link');repo.hidden=!state.repository;if(state.repository)repo.href='https://github.com/'+state.repository;
   $('update-state').textContent=!state.repository?'GitHub 仓库待公布，尚未启用版本检查':state.error?'检查暂未成功：'+state.error:state.available?'发现新版本 '+state.version:state.version?'已是当前发布的最新版本':'尚未检查更新';
   $('last-check').textContent=state.checkedAt?'上次检查：'+new Date(state.checkedAt).toLocaleString()+' · 浏览器运行期间每小时检查':'';
   $('release-link').hidden=!state.url;if(state.url)$('release-link').href=state.url;
   $('release-notes').hidden=!state.notes;$('release-notes').textContent=state.notes||'';
   $('directory-state').textContent=root?'已选择：'+root.name:'尚未授权';const journal=await DLF.stored('journal');$('restore').hidden=!journal||journal.phase==='restored';
   if(journal?.phase==='writing')message('发现上次未完成的程序更新，请先恢复上次版本。');busyState(busy);
 }
 $('repository-form').onsubmit=async e=>{e.preventDefault();if(busy)return;busyState(true);try{await send({type:'releaseRepository',value:$('repository').value});message('更新来源已保存。');await send({type:'releaseCheck'});}catch(e){message(e.message);}finally{busyState(false);await render();}};
 $('check').onclick=async()=>{busyState(true);try{message('正在检查 GitHub 正式发布版本…');await send({type:'releaseCheck'});message('检查结束。');}catch(e){message(e.message);}finally{busyState(false);await render();}};
 $('choose-directory').onclick=async()=>{busyState(true);try{root=await DLF.choose();message('已验证原安装目录；后续更新使用此文件夹。');}catch(e){message(e.name==='AbortError'?'已取消选择，没有修改程序。':e.message);}finally{busyState(false);await render();}};
 $('install').onclick=async()=>{
   if(busy)return;busyState(true);
   try{
     if(!root)root=await DLF.choose();else await DLF.permission(root);
     message('正在下载并校验更新包…');const response=await send({type:'releaseBundle'});const pack=await DLU.unpack(response.bundle,response.release);
     await DLF.apply(root,pack,(done,total)=>message(`正在安装 ${done}/${total}，请不要关闭此页…`));
     await chrome.storage.local.set({lastProgramUpdate:{from:state.current,to:pack.version,at:Date.now()}});
     message('更新完成，正在重新加载扩展。请重新打开工具；如浏览器提示新权限，请允许后启用。');$('reload').hidden=false;busyState(false);chrome.runtime.reload();
   }catch(e){message(e.name==='AbortError'?'已取消更新，原程序保持不变。':e.message);}finally{busyState(false);await render().catch(()=>{});}
 };
 $('restore').onclick=async()=>{if(busy)return;busyState(true);try{if(!root)throw Error('未保存安装目录，建议下载旧版 ZIP 覆盖原目录恢复');await DLF.permission(root);const version=await DLF.rollback(root);message('已恢复程序 '+version+'，正在重新加载。');busyState(false);chrome.runtime.reload();}catch(e){message(e.message);}finally{busyState(false);await render().catch(()=>{});}};
 $('reload').onclick=()=>chrome.runtime.reload();
 window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue='';}});
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(changes.releaseStatus||changes.releaseRepository))void render().catch(()=>{});});
 DLF.stored('directory').then(value=>{root=value;return render();}).catch(e=>message(e.message));
})();
