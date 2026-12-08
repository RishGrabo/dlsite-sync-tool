(() => {
 const byId=id=>document.getElementById(id),root=document.documentElement;
 const popup=new URLSearchParams(location.search).get('view')==='popup';document.body.classList.toggle('popup',popup);
 let config=DLA.normalize(DLA.defaults),saveTimer,saveChain=Promise.resolve(),pending=0,coverItem,coverBusy=false,lensOn=false,lensDirty=true,lastPoint={x:300,y:300},zoomScale=1,zoomX=0,zoomY=0,drag;
 const message=(id,text)=>{byId(id).textContent=text;};
 const call=async payload=>{const r=await chrome.runtime.sendMessage(payload);if(!r?.ok)throw new Error(r?.error||'保存失败');return r;};
 const rgba=(hex,opacity)=>{const n=parseInt(hex.slice(1),16);return `rgba(${n>>16},${(n>>8)&255},${n&255},${opacity/100})`;};
 function apply(){
  root.classList.toggle('r18-visible',config.allowR18);byId('r18-toggle').setAttribute('aria-pressed',String(config.allowR18));byId('r18-toggle').textContent=config.allowR18?'R18 封面：显示':'R18 封面：模糊';
  for(const key of ['accent','page','panel','ink'])root.style.setProperty('--'+key,config[key]);
  for(const [key,css,unit]of [['cardSize','card-size','px'],['gap','gap','px'],['radius','radius','px'],['iconSize','icon-size','px'],['ratio','ratio',''],['coverFit','cover-fit','']])root.style.setProperty('--'+css,config[key]+unit);
  root.style.fontSize=(14*config.uiScale/100)+'px';root.style.setProperty('--panel-bg',rgba(config.panel,config.panelOpacity));root.style.setProperty('--card-bg',rgba(config.panel,config.cardOpacity));
  const rgb=config.accent.match(/[a-f0-9]{2}/gi).map(x=>parseInt(x,16));root.style.setProperty('--accent-ink',rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>155?'#142525':'#ffffff');
  const wallpaper=byId('wallpaper'),image=!popup&&config.wideBackground?config.wideBackground:config.background;
  wallpaper.style.backgroundImage=image?`url("${image}")`:'none';wallpaper.style.opacity=config.wallpaperOpacity/100;wallpaper.style.filter=`blur(${config.blur}px)`;wallpaper.style.backgroundSize=config.wallpaperFit==='repeat'?'auto':config.wallpaperFit;wallpaper.style.backgroundRepeat=config.wallpaperFit==='repeat'?'repeat':'no-repeat';
  document.body.classList.toggle('minimal',config.minimal);document.body.classList.toggle('focus',config.focus);
  byId('focus-toggle').setAttribute('aria-pressed',String(config.focus));byId('focus-toggle').textContent=config.focus?'退出专注':'专注浏览';
  byId('brand-icon').src=config.icon||'icons/icon-48.png';document.querySelector('link[rel=icon]').href=config.icon||'icons/icon-32.png';
  for(const node of document.querySelectorAll('[data-output]')){const k=node.dataset.output;node.textContent=config[k]+(['uiScale','panelOpacity','cardOpacity','wallpaperOpacity'].includes(k)?'%':k==='lensScale'?'×':'px');}
  for(const [id,key]of [['background-state','background'],['wide-background-state','wideBackground'],['icon-state','icon']])byId(id).textContent=config[key]?'已设置':'默认';
  for(const b of document.querySelectorAll('[data-theme]'))b.setAttribute('aria-pressed',String(b.dataset.theme===config.theme));
  lensDirty=true;
 }
 function fill(){for(const node of document.querySelectorAll('[data-setting]')){const value=config[node.dataset.setting];if(node.type==='checkbox')node.checked=value;else node.value=value;}const preset=[50,100,150,200].includes(config.pageSize)?String(config.pageSize):'custom';byId('page-size-preset').value=preset;byId('page-size-custom-wrap').hidden=preset!=='custom';apply();}
 function save(log=true){
  clearTimeout(saveTimer);saveTimer=null;const value=structuredClone(config);pending++;
  saveChain=saveChain.catch(()=>{}).then(()=>call({type:'appearance',value,log})).then(()=>message('appearance-status','外观已保存，其他作品库窗口会同步。')).catch(e=>message('appearance-status','未能保存：'+e.message)).finally(()=>{pending--;});return saveChain;
 }
 function changed(){apply();message('appearance-status','正在保存…');clearTimeout(saveTimer);saveTimer=setTimeout(()=>save(),350);}
 async function load(){const data=await chrome.storage.local.get('appearance');config=DLA.normalize(data.appearance||DLA.defaults);fill();}
 for(const [key,theme]of Object.entries(DLA.themes)){const b=document.createElement('button');b.type='button';b.dataset.theme=key;const swatch=document.createElement('span');swatch.className='swatch';swatch.style.backgroundColor=theme.accent;b.append(swatch,document.createTextNode(theme.label));b.onclick=()=>{config={...config,...theme,theme:key};fill();void save();};byId('theme-presets').append(b);}
 document.querySelectorAll('[data-setting]').forEach(node=>node.addEventListener('input',()=>{const key=node.dataset.setting;if(node.type==='number'&&!node.validity.valid){message('appearance-status','请输入 1–50000 之间的整数，原设置保持不变。');return;}config[key]=node.type==='checkbox'?node.checked:['range','number'].includes(node.type)?Number(node.value):node.value;if(node.type==='color')config.theme='custom';changed();}));
 byId('page-size-preset').onchange=()=>{const value=byId('page-size-preset').value;byId('page-size-custom-wrap').hidden=value!=='custom';if(value==='custom'){byId('page-size-custom').focus();return;}config.pageSize=Number(value);byId('page-size-custom').value=value;changed();};
 document.querySelectorAll('[data-density]').forEach(button=>button.onclick=()=>{const modes={dense:{cardSize:104,gap:4,uiScale:90,minimal:true},balanced:{cardSize:150,gap:10,uiScale:100,minimal:false},large:{cardSize:250,gap:18,uiScale:110,minimal:false}};Object.assign(config,modes[button.dataset.density]);fill();void save();});
 byId('appearance-open').onclick=()=>{fill();lens(false);byId('appearance-dialog').showModal();};
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>byId(b.dataset.close).close());
 byId('appearance-dialog').addEventListener('close',()=>{if(saveTimer)void save();});
 byId('r18-toggle').onclick=()=>{config.allowR18=!config.allowR18;apply();const checkbox=document.querySelector('[data-setting="allowR18"]');checkbox.checked=config.allowR18;void save();};
 byId('focus-toggle').onclick=()=>{config.focus=!config.focus;apply();void save();};
 async function imageFile(file,maxSize,icon=false){
  if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('请选择 PNG、JPG 或 WebP 图片');
  if(file.size>20*1024*1024)throw new Error('原图不能超过 20 MB');
  const bmp=await createImageBitmap(file);if(bmp.width*bmp.height>80000000){bmp.close();throw new Error('图片分辨率过大，请先缩小');}
  const scale=Math.min(1,maxSize/Math.max(bmp.width,bmp.height));const canvas=document.createElement('canvas');
  canvas.width=icon?128:Math.max(1,Math.round(bmp.width*scale));canvas.height=icon?128:Math.max(1,Math.round(bmp.height*scale));const ctx=canvas.getContext('2d');
  if(icon){const ratio=Math.min(128/bmp.width,128/bmp.height),w=bmp.width*ratio,h=bmp.height*ratio;ctx.drawImage(bmp,(128-w)/2,(128-h)/2,w,h);}else ctx.drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close();
  const encoded=canvas.toDataURL(icon?'image/png':'image/webp',.87);if(!DLA.localImage(encoded))throw new Error('处理后的图片过大，请换用较小图片');return encoded;
 }
 for(const [id,key,max]of [['background-file','background',2400],['wide-background-file','wideBackground',2400],['icon-file','icon',128]])byId(id).onchange=async()=>{const input=byId(id);if(!input.files[0])return;input.disabled=true;try{config[key]=await imageFile(input.files[0],max,key==='icon');fill();await save();}catch(e){message('appearance-status',e.message);}finally{input.disabled=false;input.value='';}};
 for(const [id,key]of [['background-clear','background'],['wide-background-clear','wideBackground'],['icon-clear','icon']])byId(id).onclick=()=>{config[key]='';fill();void save();};
 function download(name,value){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 byId('appearance-export').onclick=()=>download('dlsite-appearance.json',{format:'dlsite-appearance',version:1,appearance:config});
 byId('appearance-import').onclick=()=>byId('appearance-file').click();
 byId('appearance-file').onchange=async()=>{const input=byId('appearance-file');try{const file=input.files[0];if(!file)return;if(file.size>25*1024*1024)throw new Error('外观备份不能超过 25 MB');const data=JSON.parse(await file.text());if(data.format!=='dlsite-appearance'||data.version!==1||!data.appearance||typeof data.appearance!=='object')throw new Error('不是有效的外观备份');config=DLA.normalize(data.appearance);fill();await save();}catch(e){message('appearance-status',e.message);}finally{input.value='';}};
 byId('appearance-reset').onclick=()=>{config=DLA.normalize(DLA.defaults);fill();void save();};
 function protectPreview(node,item){node.classList.toggle('privacy-cover',DLM.sensitiveCover(item));node.title=item.ageRating==='r18'?'R18':item.ageRating==='all'?'非 R18':'分级待确认';}
 globalThis.DLUI={
  cover(item){protectPreview(byId('cover-preview'),item);coverItem=item;byId('cover-name').textContent=item.title+' · '+item.id;byId('cover-sample').src=item.customCover||item.cover||'icons/icon-128.png';message('cover-status','');lens(false);byId('cover-dialog').showModal();},
  zoom(item){protectPreview(byId('zoom-stage'),item);zoomScale=1;zoomX=zoomY=0;byId('zoom-title').textContent=item.title+' · '+item.id;byId('zoom-image').src=item.customCover||item.cover;byId('zoom-image').alt=item.title;zoomPaint();lens(false);byId('zoom-dialog').showModal();}
 };
 byId('cover-file').onchange=async()=>{const input=byId('cover-file');if(!input.files[0]||coverBusy)return;coverBusy=true;input.disabled=true;byId('cover-restore').disabled=true;const id=coverItem.id;try{const image=await imageFile(input.files[0],1600);await call({type:'customCover',id,image});if(coverItem.id===id){byId('cover-sample').src=image;coverItem.customCover=image;}message('cover-status','已保存此作品的预览图；自动更新会保留它。');}catch(e){message('cover-status',e.message);}finally{input.value='';input.disabled=false;coverBusy=false;byId('cover-restore').disabled=false;}};
 byId('cover-restore').onclick=async()=>{try{await call({type:'customCover',id:coverItem.id,image:''});coverItem.customCover='';byId('cover-sample').src=coverItem.cover||'icons/icon-128.png';message('cover-status','已恢复 DLsite 封面。');}catch(e){message('cover-status',e.message);}};
 function zoomPaint(){byId('zoom-image').style.transform=`translate(${zoomX}px,${zoomY}px) scale(${zoomScale})`;byId('zoom-level').textContent=Math.round(zoomScale*100)+'%';}
 function zoomBy(factor){zoomScale=Math.max(.5,Math.min(8,zoomScale*factor));zoomPaint();}
 byId('zoom-plus').onclick=()=>zoomBy(1.25);byId('zoom-minus').onclick=()=>zoomBy(.8);byId('zoom-reset').onclick=()=>{zoomScale=1;zoomX=zoomY=0;zoomPaint();};
 byId('zoom-stage').addEventListener('wheel',event=>{if(event.ctrlKey)return;event.preventDefault();zoomBy(event.deltaY<0?1.1:1/1.1);},{passive:false});
 byId('zoom-stage').onpointerdown=e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,ox:zoomX,oy:zoomY};e.currentTarget.setPointerCapture(e.pointerId);};
 byId('zoom-stage').onpointermove=e=>{if(!drag)return;zoomX=drag.ox+e.clientX-drag.x;zoomY=drag.oy+e.clientY-drag.y;zoomPaint();};
 byId('zoom-stage').onpointerup=byId('zoom-stage').onpointercancel=()=>{drag=null;};
 function buildLens(){const copy=document.createElement('div');copy.className='lens-copy';copy.inert=true;copy.style.width=document.documentElement.clientWidth+'px';for(const source of [document.querySelector('header'),document.querySelector('main'),document.querySelector('footer')]){const clone=source.cloneNode(true);clone.querySelectorAll('[id]').forEach(n=>{const original=byId(n.id);if(original){const style=getComputedStyle(original);for(const key of ['display','margin','padding','font-size','line-height','color','min-height','width','height','border-radius'])n.style.setProperty(key,style.getPropertyValue(key));}n.removeAttribute('id');});clone.querySelectorAll('img').forEach(n=>n.loading='eager');copy.append(clone);}byId('lens-content').replaceChildren(copy);lensDirty=false;}
 function moveLens(){if(!lensOn)return;if(lensDirty)buildLens();const {x,y}=lastPoint;const box=byId('page-lens'),scale=config.lensScale,w=280,h=240;
  const left=x+w+30<innerWidth?x+24:Math.max(0,x-w-24),top=Math.max(0,Math.min(innerHeight-h-8,y-h/2));box.style.left=left+'px';box.style.top=top+'px';
  byId('lens-content').style.transform=`translate(${w/2-x*scale}px,${h/2-(y+scrollY)*scale}px) scale(${scale})`;
 }
 function lens(on){lensOn=on;byId('page-lens').hidden=!on;byId('lens-toggle').setAttribute('aria-pressed',String(on));if(on){lensDirty=true;moveLens();}}
 byId('lens-toggle').onclick=()=>lens(!lensOn);
 let lensFrame=0;document.addEventListener('pointermove',e=>{if(!lensOn)return;lastPoint={x:e.clientX,y:e.clientY};cancelAnimationFrame(lensFrame);lensFrame=requestAnimationFrame(moveLens);});
 window.addEventListener('scroll',()=>{if(lensOn)moveLens();},{passive:true});window.addEventListener('resize',()=>{lensDirty=true;if(lensOn)moveLens();});window.addEventListener('library-rendered',()=>{lensDirty=true;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&lensOn)lens(false);});
 async function releaseLog(){const data=await (await fetch('changelog.json')).json();byId('release-log').replaceChildren();for(const release of data){const article=document.createElement('section');article.className='release';const h=document.createElement('h3');h.textContent=release.version+' · '+release.title;const stamp=document.createElement('small');stamp.textContent=release.date;h.append(stamp);const ul=document.createElement('ul');for(const change of release.changes){const li=document.createElement('li');li.textContent=change;ul.append(li);}article.append(h,ul);byId('release-log').append(article);}}
 async function activityLog(){const data=await chrome.storage.local.get(['activityLog','syncJob']);byId('activity-log').replaceChildren();const records=[...(data.activityLog||[])];if(data.syncJob?.message)records.unshift({at:data.syncJob.finishedAt||data.syncJob.startedAt,message:'当前任务：'+data.syncJob.message});if(!records.length)byId('activity-log').textContent='暂无运行记录。';for(const row of records){const div=document.createElement('div');div.className='activity';const time=document.createElement('time');time.textContent=new Date(row.at).toLocaleString('zh-CN');const span=document.createElement('span');span.textContent=row.message;div.append(time,span);byId('activity-log').append(div);}}
 byId('log-open').onclick=()=>{lens(false);byId('log-dialog').showModal();void releaseLog().catch(e=>byId('release-log').textContent=e.message);void activityLog();chrome.storage.local.set({changelogSeen:chrome.runtime.getManifest().version});byId('version-label').textContent=chrome.runtime.getManifest().version;};
 function logTab(activity){byId('release-log').hidden=activity;byId('activity-log').hidden=!activity;byId('release-tab').setAttribute('aria-pressed',String(!activity));byId('activity-tab').setAttribute('aria-pressed',String(activity));}
 byId('release-tab').onclick=()=>logTab(false);byId('activity-tab').onclick=()=>{logTab(true);void activityLog();};
 chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes.appearance&&!saveTimer&&!pending){config=DLA.normalize(changes.appearance.newValue||DLA.defaults);fill();}if(byId('log-dialog').open&&(changes.activityLog||changes.syncJob))void activityLog();});
 chrome.storage.local.get('changelogSeen').then(data=>{byId('version-label').textContent=chrome.runtime.getManifest().version+(data.changelogSeen!==chrome.runtime.getManifest().version?' · 新':'');});
 void load().catch(e=>message('appearance-status',e.message));
})();
