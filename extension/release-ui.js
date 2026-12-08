(() => {
 const button=document.getElementById('program-update'),repo=document.getElementById('support-github');
 button.onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('update.html')});
 async function render(){const response=await chrome.runtime.sendMessage({type:'releaseStatus'});if(!response?.ok)return;const s=response.release;
  button.textContent=s.available?'新版 '+s.version+' ↑':'检查版本';button.title=s.error||'每小时检查 GitHub 发布版本';button.classList.toggle('new-release',s.available);
  repo.replaceChildren();if(s.repository){const a=document.createElement('a');a.href='https://github.com/'+s.repository;a.target='_blank';a.rel='noopener noreferrer';a.textContent='GitHub 开源仓库 ↗';repo.append(a);}else{const text=document.createElement('span');text.textContent='GitHub 仓库待公布';repo.append(text);}const settings=document.createElement('button');settings.textContent='更新与仓库设置';settings.onclick=button.onclick;repo.append(settings);
 }
 chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(changes.releaseStatus||changes.releaseRepository))void render().catch(()=>{});});void render().catch(()=>{});
})();
