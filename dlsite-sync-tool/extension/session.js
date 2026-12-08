(() => {
  const site=/(^|\.)dlsite\.com$/.test(location.hostname)?'dlsite':'bgm';
  let last='';
  function report(){
    const evidence=DLP.session(document,location.href,site);
    if(evidence.state==='unknown')return;
    const key=JSON.stringify(evidence);if(key===last)return;last=key;
    chrome.runtime.sendMessage({type:'sessionEvidence',site,evidence}).catch(()=>{});
  }
  report();
  let timer;const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(report,800);});
  observer.observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener('pageshow',()=>{last='';report();});
})();
