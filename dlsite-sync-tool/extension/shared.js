globalThis.DLM = (() => {
  const prefix = 'completed:';
  const validId = v => typeof v === 'string' && /^(RJ|BJ|VJ)\d{6,12}$/.test(v);
  const str = (v, n = 500) => typeof v === 'string' ? v.slice(0,n) : '';
  const time = (v, fallback = 0) => Number.isFinite(v) && v > 0 ? v : fallback;
  function productURL(value, base) {
    try {
      const u = new URL(value, base);
      if (u.protocol !== 'https:' || !/(^|\.)dlsite\.com$/i.test(u.hostname)) return null;
      const m = u.pathname.match(/\/work\/=(?:\/[^/]*)*\/product_id\/((?:RJ|BJ|VJ)\d{6,12})(?:\.html)?(?:\/|$)/i);
      return m ? {id:m[1].toUpperCase(), url:u.origin+u.pathname} : null;
    } catch { return null; }
  }
  function imageURL(value) {
    try { const u = new URL(value,'https://www.dlsite.com'); return typeof value==='string' && value && u.protocol==='https:' && /(^|\.)(dlsite\.jp|dlsite\.com)$/.test(u.hostname) ? u.href : ''; } catch { return ''; }
  }
  function bgmURL(value) {
    try { const u = new URL(value); const m = u.pathname.match(/^\/subject\/(\d+)\/?$/); return u.protocol==='https:' && ['bgm.tv','bangumi.tv','chii.in'].includes(u.hostname) && m ? `https://bgm.tv/subject/${m[1]}` : ''; } catch { return ''; }
  }
  function defaultURL(id) { return `https://www.dlsite.com/${id.startsWith('BJ')?'books':id.startsWith('VJ')?'pro':'home'}/work/=/product_id/${id}.html`; }
  const googleURL=(title,id='')=>'https://www.google.com/search?q='+encodeURIComponent([title,id,'DLsite'].filter(Boolean).join(' '));
  const bgmSearch=title=>'https://bgm.tv/subject_search/'+encodeURIComponent(title)+'?cat=all';
  function ageText(value){
    const v=str(value,180).trim();
    if(/(?:^|[^a-z0-9])(?:r[- ]?18(?:g)?|18[+]|18禁|adult|explicit)(?:$|[^a-z0-9])|18歳未満|18岁以下|18歳以上|18岁以上|CERO[ :：]*Z|成人向|成人指定|成人のみ|仅限成人/i.test(v))return 'r18';
    if(/^(?:general|all|all[- ]?ages|全年[龄齢齡]|一般向け|非r18|全年齢対象|全年齢向け|R[- ]?15|[0-9]|1[0-7][+]|CERO[ :：]*[ABCD])$/i.test(v))return 'all';
    return 'unknown';
  }
  function ageEvidence(raw={}){
    const out={};for(const site of ['dlsite','asmr','bgm']){const row=raw?.[site];if(!row||!['all','r18','r15'].includes(row.rating))continue;
      out[site]={rating:row.rating==='r15'?'all':row.rating,kind:row.kind==='flag'?'flag':'explicit',at:time(row.at),detail:str(row.detail,120)};
    }return out;
  }
  function resolveAge(raw){
    const evidence=ageEvidence(raw.ratingEvidence);const linked=bgmURL(raw.bgm?.url);
    const linkedEvidence=linked&&ageEvidence({bgm:raw.bgm?.ageEvidence}).bgm;
    if(!linked)delete evidence.bgm;else if(linkedEvidence)evidence.bgm=linkedEvidence;
    if(!Object.keys(evidence).length&&!raw.ratingSource&&['all','r15','r18'].includes(raw.ageRating))evidence.dlsite={rating:raw.ageRating==='r15'?'all':raw.ageRating,kind:'explicit',at:time(raw.metadataAt),detail:'已保存的 DLsite 分级'};
    const ranked=Object.entries(evidence).sort(([a,x],[b,y])=>{const rank=(site,row)=>site==='dlsite'?0:row.kind==='explicit'?(site==='asmr'?1:2):3;return rank(a,x)-rank(b,y)||(x.rating===y.rating?0:x.rating==='r18'?-1:1);});
    return {rating:ranked[0]?.[1].rating||'unknown',source:ranked[0]?.[0]||'',evidence};
  }
  function asmrAge(data){const explicit=ageText(data?.age_category_string);if(explicit!=='unknown')return {rating:explicit,kind:'explicit',at:Date.now(),detail:'ASMR.one age_category_string'};
    return typeof data?.nsfw==='boolean'?{rating:data.nsfw?'r18':'all',kind:'flag',at:Date.now(),detail:'ASMR.one nsfw'}:null;
  }
  function bgm(raw = {}) {
    const url = bgmURL(raw.url);
    return {status:url ? 'linked' : raw.status==='absent' && raw.manual===true ? 'absent':'unknown', url,
      ageEvidence:ageEvidence({bgm:raw.ageEvidence}).bgm||null,manual:raw.manual===true, checkedAt:time(raw.checkedAt), title:str(raw.title), error:str(raw.error,240),
      candidates:(Array.isArray(raw.candidates)?raw.candidates:[]).slice(0,12).map(x=>({url:bgmURL(x.url),title:str(x.title)})).filter(x=>x.url)};
  }
  function record(raw) {
    if (!raw || !validId(raw.id)) throw new Error('作品编号格式不正确（例如 RJ01234567）。');
    const age=resolveAge(raw);
    const p=productURL(raw.url), completedAt=time(raw.completedAt,Date.now());
    return {id:raw.id, title:str(raw.title)||raw.id, url:p?.id===raw.id?p.url:defaultURL(raw.id), completedAt,
      state:raw.state==='abandoned'?'abandoned':'completed',stateOrigin:['sync','related'].includes(raw.stateOrigin)?raw.stateOrigin:'manual',
      audioOriginal:validId(raw.audioOriginal?.id)?{id:raw.audioOriginal.id,url:productURL(raw.audioOriginal.url)?.id===raw.audioOriginal.id?productURL(raw.audioOriginal.url).url:defaultURL(raw.audioOriginal.id)}:null,
      audioCanonicalError:str(raw.audioCanonicalError,240),
      variants:variants(raw.variants,raw.id),relatedFrom:[...new Set((Array.isArray(raw.relatedFrom)?raw.relatedFrom:[]).filter(validId))].slice(0,500),
      sources:(Array.isArray(raw.sources)?raw.sources:[]).slice(0,50).map(x=>({site:['bgm','asmr'].includes(x.site)?x.site:'',key:str(x.key,160),url:x.site==='bgm'?bgmURL(x.url):/^https:\/\/(?:www\.)?asmr\.one\/work\/[A-Za-z0-9/_-]+$/.test(x.url||'')?x.url:'',at:time(x.at)})).filter(x=>x.site&&x.key),
      addedAt:time(raw.addedAt,completedAt), cover:imageURL(raw.cover), maker:str(raw.maker), makerId:str(raw.makerId,32),
      ageRating:age.rating,ratingSource:age.source,ratingEvidence:age.evidence,
      typeCode:str(raw.typeCode,40), typeName:str(raw.typeName,100), category:str(raw.category,80), floor:str(raw.floor,40),
      genres:(Array.isArray(raw.genres)?raw.genres:[]).slice(0,80).map(x=>str(x,80)).filter(Boolean),
      metadataAt:time(raw.metadataAt), metadataError:str(raw.metadataError,240), bgm:bgm(raw.bgm),
      customCover:typeof raw.customCover==='string' && raw.customCover.length<=6000000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(raw.customCover)?raw.customCover:''};
  }
  function variants(raw,self='') {
    const rows=new Map();
    for(const row of (Array.isArray(raw)?raw:[]).slice(0,500)){
      if(!row||!validId(row.id)||row.id===self)continue;
      const p=productURL(row.url);
      rows.set(row.id,{id:row.id,url:p?.id===row.id?p.url:defaultURL(row.id),label:str(row.label,100),kind:row.kind==='language'?'language':'edition'});
    }
    return [...rows.values()];
  }
  const sensitiveCover=item=>!['all','r15'].includes(item?.ageRating);
  const automaticOnly=item=>item?.stateOrigin==='related'&&item.state!=='abandoned'&&!(item.sources?.length);
  function webState(data,id){const direct=data[prefix+id];if(direct&&!automaticOnly(direct))return direct;if(data.syncExclusions?.[id])return null;const mark=data.variantMarks?.[id];return mark?{id,state:'completed',stateOrigin:'related',relatedFrom:mark.relatedFrom||[]}:null;}
  function backup(raw) {
    if(!raw || raw.format!=='dlsite-completed' || ![1,2].includes(raw.version) || !Array.isArray(raw.items)) throw new Error('请选择本工具导出的 JSON 备份。');
    if(raw.items.length>50000) throw new Error('单次最多导入 50,000 条。');
    return raw.items.map(record);
  }
  return {prefix,validId,str,productURL,imageURL,bgmURL,defaultURL,record,backup,bgm,googleURL,bgmSearch,variants,automaticOnly,webState,sensitiveCover,ageText,ageEvidence,resolveAge,asmrAge};
})();
