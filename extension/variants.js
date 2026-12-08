/* Related versions are website marks, never collection records. */
globalThis.DLV = (() => {
  let initializing;
  const metadata=raw=>{const item=DLM.record(raw);return {id:item.id,url:item.url,title:item.title,cover:item.cover,maker:item.maker,makerId:item.makerId,ageRating:item.ageRating,ratingEvidence:item.ratingEvidence,typeCode:item.typeCode,typeName:item.typeName,category:item.category,floor:item.floor,genres:item.genres,variants:item.variants,audioOriginal:item.audioOriginal,metadataAt:item.metadataAt};};
  async function reconcile(observed){
    const result=await serial(async()=>{
      const all=await chrome.storage.local.get(null),catalog=all.variantCatalog||{},updates={},removed=[],discover=[],converted=[];
      const records=new Map();let catalogChanged=false;
      const backup=all.variantLibraryCleanupBackup||{format:'dlsite-completed',version:2,createdAt:Date.now(),items:[]};
      const backedUp=new Set(backup.items.map(x=>x.id));
      for(const [key,raw] of Object.entries(all)){
        if(!key.startsWith(DLM.prefix))continue;
        let item=DLM.record(raw);
        if(item.stateOrigin==='related'){
          if(item.state==='abandoned'||item.sources.length){item=DLM.record({...item,stateOrigin:item.state==='abandoned'?'manual':'sync',relatedFrom:[]});updates[key]=item;}
          else{
            // Archive complete records before removing only the old automatic cards.
            if(!backedUp.has(item.id)){backup.items.push(item);backedUp.add(item.id);}
            if(!catalog[item.id]||catalog[item.id].metadataAt<item.metadataAt){catalog[item.id]=metadata(item);catalogChanged=true;}
            removed.push(item.id);continue;
          }
        }
        records.set(item.id,item);
      }
      if(observed){const item=metadata(observed);catalog[item.id]={...catalog[item.id],...item};catalogChanged=true;}
      const exclusions=all.syncExclusions||{};
      const audioBackup=all.audioOriginalCleanupBackup||{format:'dlsite-completed',version:2,createdAt:Date.now(),items:[]};
      const audioSaved=new Set(audioBackup.items.map(x=>x.id));
      for(const [id,stored] of [...records]){
        const meta=catalog[id],item=DLM.record({...stored,...(meta?.metadataAt>=stored.metadataAt?{typeCode:meta.typeCode,audioOriginal:meta.audioOriginal}:{} )});
        const japanese=DLM.variants(item.variants,item.id).filter(x=>x.kind==='language'&&/^日本語(?:\s|$|[（(])/.test(x.label));
        const original=item.audioOriginal||(japanese.length===1?{id:japanese[0].id,url:japanese[0].url}:null);
        if(item.state!=='completed'||item.typeCode!=='SOU'||!original||original.id===id)continue;
        const target=records.get(original.id);
        if(exclusions[original.id]||target?.state==='abandoned'){
          const row=DLM.record({...stored,audioCanonicalError:'日语原版已被单独撤销或抛弃，暂保留此版本。'});records.set(id,row);updates[DLM.prefix+id]=row;continue;
        }
        if(!audioSaved.has(id)){audioBackup.items.push(stored);audioSaved.add(id);}
        const variants=DLM.variants([...(target?.variants||[]),...(catalog[original.id]?.variants||[]),...item.variants,{id,url:item.url,label:'已完成的语言版本',kind:'language'}],original.id);
        const originalArchived=backup.items.find(x=>x.id===original.id);
        const base=target||catalog[original.id]||{id:original.id,url:original.url,title:original.id,typeCode:'SOU',typeName:item.typeName,category:item.category,floor:item.floor};
        const next=DLM.record({...base,id:original.id,url:original.url,state:'completed',stateOrigin:target?.stateOrigin==='manual'||item.stateOrigin==='manual'?'manual':'sync',relatedFrom:[],
          sources:[...new Map([...(target?.sources||[]),...item.sources].map(x=>[x.key,x])).values()],
          addedAt:target?Math.min(target.addedAt,item.addedAt):item.addedAt,completedAt:target?Math.min(target.completedAt,item.completedAt):item.completedAt,
          customCover:target?.customCover||originalArchived?.customCover||item.customCover,bgm:target?.bgm||originalArchived?.bgm,variants,audioOriginal:original,audioCanonicalError:''});
        catalog[id]={...catalog[id],...metadata({...item,audioOriginal:original})};catalogChanged=true;
        records.delete(id);records.set(original.id,next);delete updates[DLM.prefix+id];updates[DLM.prefix+original.id]=next;
        removed.push(id);converted.push({from:id,to:original.id});discover.push(original.id);
      }
      if(converted.length)updates.audioOriginalCleanupBackup=audioBackup;
      const edges=new Map(),refs=new Map();
      const connect=(id,other)=>{if(!edges.has(id))edges.set(id,new Set());edges.get(id).add(other);};
      const add=item=>{if(!DLM.validId(item.id))return;refs.set(item.id,{...refs.get(item.id),...item});if(!edges.has(item.id))edges.set(item.id,new Set());for(const row of DLM.variants(item.variants,item.id)){connect(item.id,row.id);connect(row.id,item.id);if(!refs.has(row.id))refs.set(row.id,row);}};
      for(const raw of Object.values(catalog))add(raw);
      for(const item of records.values())add(item);
      const visited=new Set(),marks={};
      for(const id of edges.keys()){
        if(visited.has(id))continue;
        const group=[id];visited.add(id);
        for(let i=0;i<group.length;i++)for(const neighbor of edges.get(group[i])||[])if(!visited.has(neighbor)){visited.add(neighbor);group.push(neighbor);}
        const roots=group.filter(key=>records.get(key)?.state==='completed'&&!exclusions[key]).sort();
        if(!roots.length)continue;
        for(const key of group){
          if(!records.has(key)&&!exclusions[key])marks[key]={state:'completed',relatedFrom:roots};
          // Fetch only DLsite relationships for unknown linked versions; no BGM searches or library writes.
          if(!records.has(key)&&!catalog[key]?.metadataAt&&!catalog[key]?.requestedAt){catalog[key]={...refs.get(key),id:key,url:refs.get(key)?.url||DLM.defaultURL(key),requestedAt:Date.now()};discover.push(key);catalogChanged=true;}
        }
      }
      if(catalogChanged)updates.variantCatalog=catalog;
      if(JSON.stringify(all.variantMarks||{})!==JSON.stringify(marks))updates.variantMarks=marks;
      updates.variantLibraryMode='web-only';
      if(backup.items.length)updates.variantLibraryCleanupBackup=backup;
      // Snapshot and cache commit precede deletion; retry after suspension is idempotent.
      await chrome.storage.local.set(updates);
      const removals=[...new Set(removed)].filter(id=>!records.has(id));if(removals.length)await chrome.storage.local.remove(removals.map(id=>DLM.prefix+id));
      return {added:[],removed:removals,converted,discover:[...new Set(discover)],marked:Object.keys(marks).length};
    });
    if(result.discover.length)await enqueue(result.discover);
    if(result.converted.length)await logEvent('audio',`已将 ${result.converted.length} 条音声完成记录归入日语原版，其他语言仅保留网页完成标记。`);
    if(result.removed.length)await logEvent('variants',`已移出 ${result.removed.length} 条关联或译版卡片，保留网页完成标记；原记录已保存在本机安全备份。`);
    return result;
  }
  async function initialize(){
    if(!initializing)initializing=reconcile().catch(e=>{initializing=null;throw e;});
    return initializing;
  }
  return {reconcile,initialize};
})();
