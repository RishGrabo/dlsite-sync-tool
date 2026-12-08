/* Parse only inert DOM/JSON. Never evaluate page scripts. */
globalThis.DLP = (() => {
  const text = el => el?.textContent?.replace(/\s+/g,' ').trim() || '';
  function nuxt(doc) {
    try { const a=JSON.parse(doc.querySelector('#__NUXT_DATA__')?.textContent||'[]'); return Array.isArray(a)?a:[]; } catch {return [];}
  }
  function taxonomy(doc) {
    const result = new Map(), data=nuxt(doc);
    for(const o of data) if(o && typeof o==='object' && 'work_type_value' in o) {
      const code=data[o.work_type_value], label=data[o.work_type_name], category=data[o.work_type_category_id];
      if(typeof code==='string' && typeof label==='string') result.set('type:'+code,{kind:'type',code,label,category:typeof category==='string'?category:''});
    }
    for(const o of data) if(o && typeof o==='object' && 'genre_key' in o && 'genre_name' in o) {
      const code=data[o.genre_key],label=data[o.genre_name];
      if(typeof code==='string'&&typeof label==='string')result.set('genre:'+code,{kind:'genre',code,label,category:''});
    }
    for(const a of doc.querySelectorAll('a[href*="work_type"], a[href*="genre/"]')) {
      let href;try{href=decodeURIComponent(a.getAttribute('href'));}catch{continue;}
      const m=href.match(/\/(work_type_category|work_type|genre)\/([a-zA-Z0-9_-]+)(?:[/.?]|$)/);
      const label=text(a); if(!m || !label || label.length>80) continue;
      const kind=m[1]==='work_type_category'?'category':m[1]==='genre'?'genre':'type';
      const key=kind+':'+m[2]; if(!result.has(key)) result.set(key,{kind,code:m[2],label,category:''});
    }
    return [...result.values()];
  }
  function variants(doc,url,id,data=nuxt(doc),obj=data.find(x=>x&&typeof x==='object'&&data[x.product_id]===id&&'work_name' in x)) {
    const rows=[],val=(o,k)=>o&&data[o[k]];
    for(const [field,kind] of [['editions','edition'],['language_editions','language']]){
      const refs=val(obj,field);
      for(const ref of Array.isArray(refs)?refs:[]){const row=data[ref];rows.push({id:val(row,'product_id'),url:val(row,'url'),label:val(row,'display_label'),kind});}
    }
    const translation=val(obj,'translation_info');
    for(const key of ['original_workno','parent_workno']){const related=val(translation,key);if(DLM.validId(related))rows.push({id:related,kind:'language'});}
    const children=val(translation,'child_worknos');
    for(const ref of Array.isArray(children)?children:[]){const related=data[ref];if(DLM.validId(related))rows.push({id:related,kind:'language'});}
    // Only the site's explicit edition selectors; never recommendations or description links.
    for(const anchor of doc.querySelectorAll('.c-workEdition a[href]')){
      const p=DLM.productURL(anchor.getAttribute('href'),url);if(p)rows.push({...p,label:text(anchor),kind:anchor.classList.contains('c-workEdition__item--language')?'language':'edition'});
    }
    return DLM.variants(rows,id);
  }
  function audioOriginal(doc,url,data,obj,typeCode){
    if(typeCode!=='SOU')return null;
    const val=(o,key)=>o&&data[o[key]],found=new Map();
    const refs=val(obj,'language_editions');
    for(const ref of Array.isArray(refs)?refs:[]){const row=data[ref],langs=val(row,'lang');const codes=Array.isArray(langs)?langs.map(x=>data[x]):[];
      if(!codes.includes('JPN')&&val(row,'display_label')!=='日本語')continue;
      const id=val(row,'product_id');if(DLM.validId(id))found.set(id,{id,url:DLM.productURL(val(row,'url'),url)?.url||DLM.defaultURL(id)});
    }
    for(const a of doc.querySelectorAll('.c-workEdition__item--language[href]')){if(!/^日本語(?:\s|$|[（(])/.test(text(a)))continue;const p=DLM.productURL(a.getAttribute('href'),url);if(p)found.set(p.id,p);}
    return found.size===1?[...found.values()][0]:null;
  }
  function product(doc,url,id) {
    const expected=id||DLM.productURL(url)?.id;
    const data=nuxt(doc), obj=data.find(x=>x&&typeof x==='object'&&data[x.product_id]===expected&&'work_name' in x);
    const val=(o,key)=>o&&data[o[key]];
    const maker=val(obj,'maker'), type=val(obj,'work_type'), image=val(obj,'image_main');
    let structured;
    for(const script of doc.querySelectorAll('script[type="application/ld+json"]')){
      try {const j=JSON.parse(script.textContent);const list=Array.isArray(j)?j:[j,...(j['@graph']||[])];structured=list.find(x=>x['@type']==='Product')||structured;}catch{}
    }
    const canonical=DLM.productURL(val(obj,'url')||doc.querySelector('link[rel="canonical"]')?.getAttribute('href')||structured?.offers?.url||url,url);
    const title=val(obj,'work_name')||structured?.name||text(doc.querySelector('#work_name, h1'));
    if(!canonical || canonical.id!==expected || !title || (!obj&&!structured&&!doc.querySelector('#work_name'))) throw new Error('作品页面未提供可识别资料，可能需要登录或验证。');
    const typeLink=[...doc.querySelectorAll('a[href*="/work_type/"]')].find(a=>a.getAttribute('href').includes('from/icon.work'));
    const makerLink=doc.querySelector('.c-productInfo__makerName, #work_maker a, .maker_name a');
    const genreRefs=val(obj,'genres');
    const genres=Array.isArray(genreRefs)?genreRefs.map(ref=>val(data[ref],'genre_name')).filter(x=>typeof x==='string'):[...doc.querySelectorAll('#work_outline a[href*="/genre/"], .c-productInfo a[href*="/genre/"]')].map(text).filter(Boolean);
    const typeCode=val(type,'work_type_value')||typeLink?.getAttribute('href').match(/\/work_type\/([^/]+)/)?.[1]||doc.querySelector('[data-work_type]')?.getAttribute('data-work_type')||'';
    const structuredImage=typeof structured?.image==='string'?structured.image:structured?.image?.[0];
    const ageCode=val(obj,'age_category');
    const ageRating=ageCode===3?'r18':ageCode===1?'all':ageCode===2?'all':/^R[- ]?18$|^18[+]$|^18禁$/i.test(String(structured?.contentRating||''))?'r18':/^(全年齢|All ages|一般向け)$/i.test(String(structured?.contentRating||''))?'all':'unknown';
    return {id:expected,title, url:canonical.url,ageRating,ratingEvidence:ageRating!=='unknown'?{dlsite:{rating:ageRating,kind:'explicit',at:Date.now(),detail:'DLsite age_category'}}:{},
      cover:DLM.imageURL(doc.querySelector('meta[property="og:image"]')?.content||structuredImage||val(image,'url')||''),
      maker:val(maker,'maker_name')||structured?.brand?.name||text(makerLink),makerId:val(maker,'maker_id')||'',
      typeCode,audioOriginal:audioOriginal(doc,url,data,obj,typeCode),
      typeName:val(type,'work_type_name')||text(typeLink),category:val(type,'work_type_category_id')||'',
      floor:new URL(canonical.url).pathname.split('/')[1],genres:[...new Set(genres)],variants:variants(doc,url,expected,data,obj),metadataAt:Date.now(),metadataError:''};
  }
  function session(doc,url,site) {
    const title=text(doc.querySelector('title'));
    if(/Just a moment|Access denied|Attention Required|验证码/i.test(title)||doc.querySelector('#challenge-form, #cf-challenge-running')) return {state:'unknown',message:'网站要求验证，请在网站页面完成后重试'};
    if(site==='bgm') {
      const logout=doc.querySelector('a[href*="/logout"]');
      const user=doc.querySelector('#headerNeue2 .idBadgerNeue a[href*="/user/"], .idBadgerNeue a[href*="/user/"]');
      if(logout || user) return {state:'signedIn', name:text(user)||'Bangumi 用户', username:user?.getAttribute('href')?.match(/\/user\/([^/?#]+)/)?.[1]||'',origin:new URL(url).origin};
      if(doc.querySelector('.guest a[href*="/login"], a.guest.login, form[action*="/login"]')||/需要您.*登录/.test(text(doc.querySelector('#columnA, #main, .message')))) return {state:'signedOut',message:'请登录 Bangumi'};
    } else {
      if(doc.querySelector('a[href*="logout"], form[action*="logout"]')) return {state:'signedIn',name:'DLsite 用户'};
      const u=new URL(url);
      if(u.hostname==='login.dlsite.com'||/\/login(?:[/.]|$)|\/register/.test(u.pathname)||doc.querySelector('form[action*="/login"]')) return {state:'signedOut',message:'请登录 DLsite'};
      if(/\/mypage\/userbuy/.test(u.pathname) && doc.querySelector('#main_inner, #mypage, .mypage, #work_list') && /購入済|購入履歴|已购|已購|Purchased/.test(text(doc.body))) return {state:'signedIn',name:'DLsite 用户'};
    }
    return {state:'unknown',message:'未能确认登录状态，请打开网站登录后重新检测'};
  }
  function search(doc,url) {
    if(/Just a moment|Access denied/.test(doc.title)||doc.querySelector('#challenge-form')) throw new Error('Bangumi 要求网站验证');
    if(!/条目搜索|條目搜索|Search/.test(doc.title) && !doc.querySelector('#browserItemList')) throw new Error('Bangumi 搜索页面无法识别');
    const found=new Map();
    for(const a of doc.querySelectorAll('#browserItemList h3 a[href*="/subject/"], .browserList h3 a[href*="/subject/"]')){
      const link=DLM.bgmURL(new URL(a.getAttribute('href'),url).href); if(link) found.set(link,{url:link,title:text(a)});
    }
    return [...found.values()].slice(0,12);
  }
  function bgmAge(doc){
    for(const li of doc.querySelectorAll('#infobox li')){
      const label=text(li.querySelector('.tip')).replace(/[:：]$/,'').trim();
      if(!/^(?:遊玩分級|游玩分级|年[龄齢齡](?:分[级級]|制限|指定|区分)|対象年齢|对[象應]年龄|分[级級]|年龄限制|年龄分级|适用年龄|Age rating|Content rating)$/i.test(label))continue;
      const value=text(li).slice(text(li.querySelector('.tip')).length).trim(),rating=DLM.ageText(value);
      if(rating!=='unknown')return {rating,kind:'explicit',at:Date.now(),detail:'Bangumi '+label+': '+value};
    }return null;
  }
  function subject(doc,url,id) {
    const root=doc.querySelector('#infobox');
    if(!root || !doc.querySelector('#headerSubject')) throw new Error('Bangumi 条目不可访问或需要登录');
    const info=text(root);
    const linked=[...root.querySelectorAll('a[href]')].some(a=>DLM.productURL(a.getAttribute('href'))?.id===id);
    const exact=linked||new RegExp('(?:^|[^A-Z0-9])'+id+'(?:[^0-9]|$)','i').test(info);
    return {url:DLM.bgmURL(url),title:text(doc.querySelector('#headerSubject h1 a, #headerSubject h1')),exact,ageEvidence:bgmAge(doc)};
  }
  function collection(doc,url){
    if(/Just a moment|Access denied/.test(doc.title)||doc.querySelector('#challenge-form'))throw new Error('Bangumi 需要网站验证');
    const list=doc.querySelector('#browserItemList');
    const empty=/暂无|尚无|没有收藏|没有符合|還沒有|还没有|列表为空|没有找到/.test(text(doc.querySelector('#columnA, #columnA .collectInfo')));
    if(!list&&!empty)throw new Error('无法读取 Bangumi 已完成列表，请确认登录或收藏可见性');
    const items=[];
    for(const li of list?.querySelectorAll('li[id^="item_"]')||[]){const a=li.querySelector('h3 a[href*="/subject/"]');if(!a)continue;const link=DLM.bgmURL(new URL(a.getAttribute('href'),url).href);if(link)items.push({key:'bgm:'+link.split('/').pop(),site:'bgm',url:link,title:text(a),originalTitle:text(li.querySelector('h3 small'))});}
    const current=Number(new URL(url).searchParams.get('page')||1);let next='';
    for(const a of doc.querySelectorAll('#multipage a[href], .page_inner a[href]')){const u=new URL(a.getAttribute('href'),url);if(u.pathname===new URL(url).pathname&&Number(u.searchParams.get('page'))===current+1){next=u.href;break;}}
    return {items,next};
  }
  function sourceSubject(doc,url){
    const info=doc.querySelector('#infobox'),header=doc.querySelector('#headerSubject');
    if(!info||!header)throw new Error('条目资料不可见，请登录 Bangumi 后重试');
    const ids=new Map();
    for(const a of info.querySelectorAll('a[href]')){let raw=a.getAttribute('href');if(raw?.startsWith('http://'))raw=raw.replace('http://','https://');const p=DLM.productURL(raw);if(p)ids.set(p.id,p);}
    for(const match of text(info).matchAll(/\b(?:RJ|BJ|VJ)\d{6,12}\b/gi)){const id=match[0].toUpperCase();if(!ids.has(id))ids.set(id,{id,url:DLM.defaultURL(id)});}
    return {title:text(header.querySelector('h1 a, h1')),candidates:[...ids.values()],url:DLM.bgmURL(url),ageEvidence:bgmAge(doc)};
  }
  return {text,product,variants,taxonomy,session,search,subject,collection,sourceSubject};
})();
