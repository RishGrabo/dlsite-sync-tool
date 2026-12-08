chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(m?.target!=='parser'||s.id!==chrome.runtime.id)return;
  try {
    const doc=new DOMParser().parseFromString(m.html,'text/html');
    const base=doc.createElement('base');base.href=m.url;doc.head.prepend(base);
    let result;
    if(m.op==='product')result={item:DLP.product(doc,m.url,m.id),taxonomy:DLP.taxonomy(doc)};
    else if(m.op==='taxonomy')result=DLP.taxonomy(doc);
    else if(m.op==='session')result=DLP.session(doc,m.url,m.site);
    else if(m.op==='search')result=DLP.search(doc,m.url);
    else if(m.op==='subject')result=DLP.subject(doc,m.url,m.id);
    else if(m.op==='collection')result=DLP.collection(doc,m.url);
    else if(m.op==='sourceSubject')result=DLP.sourceSubject(doc,m.url);
    else throw new Error('未知解析任务');
    reply({ok:true,result});
  }catch(e){reply({ok:false,error:e.message});}
});
