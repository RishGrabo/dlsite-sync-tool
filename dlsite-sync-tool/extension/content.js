(() => {
  if (globalThis.__dlmLoaded) return;
  globalThis.__dlmLoaded = true;
  let records = {};
  let timer, toastTimer, observer;
  const entries = new Map();
  const captured = new Set();
  const webState=id=>DLM.webState(records,id);
  const signedIn = () => records.auth?.dlsite?.state === 'signedIn' && records.auth?.bgm?.state === 'signedIn';
  let activeMenu=null;
  function closeMenu(focus=false){if(!activeMenu)return;const {node,trigger}=activeMenu;node.remove();trigger.setAttribute('aria-expanded','false');activeMenu=null;if(focus)trigger.focus();}
  async function copyText(value){try{await navigator.clipboard.writeText(value);}catch{const field=document.createElement('textarea');field.value=value;field.style.cssText='position:fixed;left:-10000px;top:0';document.body.append(field);field.select();const ok=document.execCommand('copy');field.remove();if(!ok)throw new Error('复制失败，请检查浏览器剪贴板权限');}toast('已复制到剪贴板');}
  async function mark(entry,state){
    entry.button.disabled=true;
    try{
      let metadata={};if(entry.detail){try{metadata=DLP.product(document,location.href,entry.item.id);}catch{}}
      else{const img=entry.root.querySelector('img');metadata={cover:DLM.imageURL(img?.currentSrc||img?.getAttribute('data-src')||img?.src),maker:entry.root.querySelector('.maker_name a')?.textContent.trim()||''};}
      const saved={...entry.item,...metadata,state,stateOrigin:'manual',completedAt:Date.now(),addedAt:Date.now()};
      const response=await chrome.runtime.sendMessage({type:'set',done:state!=='none',state,item:saved});if(!response?.ok)throw new Error(response?.error||'保存失败');
      if(state!=='none'&&!response.webOnly)records[DLM.prefix+saved.id]=response.item||saved;else delete records[DLM.prefix+saved.id];schedule();
      if(state==='completed')toast(response.canonicalId?`已收录日语原版 ${response.canonicalId}；其他版本仅在网页标记`:'已记录完成；音声识别日语原版后统一收录，关联版本仅在网页标记');
    }catch(e){toast(e.message);}finally{entry.button.disabled=false;}
  }
  function menu(entry){
    if(activeMenu?.trigger===entry.more){closeMenu();return;}closeMenu();
    const node=document.createElement('div');node.className='dlm-menu';node.setAttribute('role','menu');node.setAttribute('aria-label',entry.item.id+' 作品操作');
    const current=records[DLM.prefix+entry.item.id];
    const title=entry.item.title&&entry.item.title!==entry.item.id?entry.item.title:current?.title||entry.item.id;
    const choices=[
      {text:'复制作品名字',run:()=>copyText(title)},
      {text:current?.bgm?.url?'前往 Bangumi 条目':'在 Bangumi 搜索条目',href:current?.bgm?.url||DLM.bgmSearch(title)},
      {text:'分享作品 · 复制链接',run:()=>copyText(current?.url||entry.item.url)},
      {text:'Google 搜索作品',href:DLM.googleURL(title,entry.item.id)},
      {text:current?.state==='abandoned'?'撤销抛弃标记':'标记为抛弃',danger:true,disabled:!signedIn(),run:()=>mark(entry,current?.state==='abandoned'?'none':'abandoned')}
    ];
    if(webState(entry.item.id)?.stateOrigin==='related')choices.push({text:'记录此版本完成（音声归入日语原版）',disabled:!signedIn(),run:()=>mark(entry,'completed')});
    for(const choice of choices){const control=document.createElement(choice.href?'a':'button');control.textContent=choice.text;control.setAttribute('role','menuitem');control.tabIndex=-1;if(choice.danger)control.classList.add('dlm-danger');if(choice.href){control.href=choice.href;control.target='_blank';control.rel='noopener noreferrer';}else{control.type='button';control.disabled=!!choice.disabled;}
      control.addEventListener('click',event=>{event.stopPropagation();if(choice.run){event.preventDefault();Promise.resolve(choice.run()).catch(e=>toast(e.message));}closeMenu();});node.append(control);
    }
    node.addEventListener('keydown',event=>{const controls=[...node.querySelectorAll('[role="menuitem"]')].filter(x=>!x.disabled);let index=controls.indexOf(document.activeElement);if(event.key==='Escape'){event.preventDefault();closeMenu(true);return;}if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();index=event.key==='Home'?0:event.key==='End'?controls.length-1:(index+(event.key==='ArrowDown'?1:-1)+controls.length)%controls.length;controls[index].focus();}});
    document.body.append(node);const rect=entry.more.getBoundingClientRect();node.style.left=Math.max(8,Math.min(innerWidth-node.offsetWidth-8,rect.right-node.offsetWidth))+'px';node.style.top=(rect.bottom+node.offsetHeight+8<innerHeight?rect.bottom+4:Math.max(8,rect.top-node.offsetHeight-4))+'px';activeMenu={node,trigger:entry.more};entry.more.setAttribute('aria-expanded','true');node.querySelector('[role="menuitem"]').focus();
  }
  document.addEventListener('pointerdown',e=>{if(activeMenu&&!activeMenu.node.contains(e.target)&&!activeMenu.trigger.contains(e.target))closeMenu();});
  window.addEventListener('scroll',()=>closeMenu(),true);window.addEventListener('resize',()=>closeMenu());
  const cards = '[data-component="search-result-item"], .search_result_img_box_inner, .search_result_work, .work_1col, .work_2col, .work_3col, .work_item, .work-item, .c-productListItem, .c-productCard, .c-mediaBlock, .ranking-card';
  function cardRoot(anchor) {
    const ids=node=>new Set([...node.querySelectorAll('a[href*="/product_id/"]')].map(a=>DLM.productURL(a.href)?.id).filter(Boolean));
    const known=anchor.closest(cards), row=anchor.closest('li, tr, article');
    if(row&&ids(row).size===1&&(!known||row.contains(known)))return row;
    if(known)return known;
    // Unnamed layouts: merge sibling cover/title links, without merging separate cards.
    let node=anchor.parentElement;
    for(let depth=0;node&&depth<5&&!node.matches('body, main, header, nav');depth++,node=node.parentElement){
      const links=[...node.querySelectorAll('a[href*="/product_id/"]')].filter(a=>DLM.productURL(a.href));
      if(ids(node).size>1)break;
      if(links.length>1)return node;
    }
    return anchor;
  }
  function toast(message) {
    let node = document.getElementById('dlm-toast');
    if (!node) { node = document.createElement('div'); node.id = 'dlm-toast'; node.setAttribute('role', 'status'); document.body.append(node); }
    node.textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.remove(), 3500);
  }
  function paint(entry) {
    const enabled = signedIn();
    const value=webState(entry.item.id);
    const abandoned=enabled&&value?.state==='abandoned';
    const done = enabled && Boolean(value)&&!abandoned;
    entry.control.dataset.state=abandoned?'abandoned':done?'completed':'none';
    entry.button.setAttribute('aria-pressed', String(done||abandoned));
    entry.button.textContent = !enabled ? '登录两站后标记' : abandoned?'✕ 已抛弃 · 改完成':done ? (value?.stateOrigin==='related'?'✓ 已完成 · 关联':'✓ 已完成 · 撤销') : '○ 标记完成';
    entry.button.disabled = !enabled;
    entry.button.title = `${entry.item.id}：${abandoned?'已抛弃；点击改为完成':done ? (value?.stateOrigin==='related'?'点击仅取消此版本的网页标记':'点击撤销完成标记') : '收录当前作品，同作品其他版本仅在网页标记'}${value?.stateOrigin==='related'?'；联动来源：'+value.relatedFrom.join('、'):''}`;
    entry.root.classList.toggle('dlm-completed-card', done);
    entry.root.classList.toggle('dlm-abandoned-card', abandoned);
  }
  function attach(root, anchor, item, detail = false) {
    const old = entries.get(root);
    if (old?.button.isConnected && old.item.id === item.id) { old.item = item; paint(old); return; }
    if (old) { old.control.remove(); root.classList.remove('dlm-completed-card','dlm-abandoned-card'); }
    const control=document.createElement('span');control.className='dlm-control';
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'dlm-button';
    const more=document.createElement('button');more.type='button';more.className='dlm-more';more.textContent='⋯';more.setAttribute('aria-label','更多作品操作');more.setAttribute('aria-haspopup','menu');more.setAttribute('aria-expanded','false');
    control.append(button,more);
    const entry = { root, button, item,control,more,detail };
    more.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();menu(entry);});
    button.addEventListener('click', async event => {
      event.preventDefault(); event.stopPropagation();
      const value=webState(entry.item.id);await mark(entry,value&&value.state!=='abandoned'?'none':'completed');
    });
    // Insert outside the title link, and outside truncated title text where possible.
    const title = anchor.closest('.work_name');
    if (detail) root.append(control);
    else if(root.querySelector('.c-mediaBlock__texts'))root.querySelector('.c-mediaBlock__texts').append(control);
    else if (title && root.contains(title)) title.after(control);
    else if (root.matches('a')) root.after(control);
    else root.append(control);
    entries.set(root, entry); paint(entry);
  }
  function scan() {
    observer?.disconnect();
    try {
      for (const [root, entry] of entries) {
        if (!root.isConnected) { entry.control.remove(); entries.delete(root); }
      }
      const detail = DLM.productURL(location.href);
      const heading = document.querySelector('#work_name, h1');
      const seen = new Set();
      if (detail && heading) {
        seen.add(heading);
        const clone = heading.cloneNode(true); clone.querySelectorAll('.dlm-control').forEach(n => n.remove());
        attach(heading, heading, { ...detail, title: clone.textContent.trim() || document.title }, true);
        if (signedIn()) {
          try { const item = DLP.product(document, location.href, detail.id),signature=detail.id+':'+item.variants.map(x=>x.id).sort().join(',');
            if(!captured.has(signature)){captured.add(signature);chrome.runtime.sendMessage({type:'capture',item}).then(r=>{if(!r?.ok)captured.delete(signature);}).catch(()=>{captured.delete(signature);});}
          } catch {}
        }
      }
      for (const anchor of document.querySelectorAll('a[href*="/product_id/"]')) {
        const item = DLM.productURL(anchor.href);
        if (!item) continue;
        const record=webState(item.id);anchor.classList.toggle('dlm-completed-link',signedIn()&&Boolean(record)&&record.state!=='abandoned');anchor.classList.toggle('dlm-abandoned-link',signedIn()&&record?.state==='abandoned');
        if (detail?.id === item.id || anchor.closest('.c-workEdition')) continue;
        const root = cardRoot(anchor);
        if (seen.has(root)) continue;
        seen.add(root);
        const titleAnchor = root.querySelector?.('.work_name a, [data-component="search-result-title-link"]') || root.querySelector('.c-mediaBlock__title')?.closest('a') || anchor;
        const titleClone=titleAnchor.cloneNode(true);titleClone.querySelectorAll('.dlm-control').forEach(n=>n.remove());
        const title = titleAnchor.getAttribute('title') || titleClone.textContent.trim() || titleAnchor.querySelector('img')?.alt || item.id;
        attach(root, titleAnchor, { ...item, title });
      }
      for (const [root,entry] of entries){if(!seen.has(root)){entry.control.remove();root.classList.remove('dlm-completed-card','dlm-abandoned-card');entries.delete(root);}else paint(entry);}
    } finally {
      observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['href', 'data-list_item_product_id'] });
    }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(scan, 120); }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) {
      if (!key.startsWith(DLM.prefix) && !['auth','variantMarks','syncExclusions'].includes(key)) continue;
      if (change.newValue) records[key] = change.newValue; else delete records[key];
    }
    schedule();
  });
  (async () => {
    try {
      records = await chrome.storage.local.get(null);
      observer = new MutationObserver(schedule);
      scan();
      window.addEventListener('popstate', schedule);
    } catch { toast('已完成标记未能启动，请刷新页面。'); }
  })();
})();
