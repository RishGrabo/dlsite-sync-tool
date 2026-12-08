/* Public release data is untrusted: validate versions, origins, paths and bytes. */
globalThis.DLU = (() => {
  const packageId='dlsite-sync-tool',assetName='extension-update.json',maxBytes=24*1024*1024;
  function version(value){if(typeof value!=='string'||!/^\d+(?:\.\d+){2,3}$/.test(value))throw Error('发布版本号无效');const parts=value.split('.').map(Number);if(parts.some(x=>x>65535))throw Error('发布版本号超出浏览器范围');return [...parts,...Array(4-parts.length).fill(0)];}
  function compare(a,b){const x=version(a),y=version(b);for(let i=0;i<4;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
  function repository(value){if(typeof value!=='string')throw Error('仓库地址无效');const name=value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'');if(!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(name)||name.includes('..'))throw Error('请输入 https://github.com/用户名/仓库名');return name;}
  function release(raw,repo,current){
    repo=repository(repo);if(raw?.draft||raw?.prerelease)throw Error('仅接受正式发布版本');
    const v=String(raw?.tag_name||'').replace(/^v/,'');version(v);
    const base='https://github.com/'+repo+'/releases/';const expected=base+'tag/'+encodeURIComponent(raw.tag_name);
    if(raw.html_url!==expected)throw Error('发布页面与所选仓库不一致');
    const asset=raw.assets?.find(x=>x.name===assetName),download=base+'download/'+encodeURIComponent(raw.tag_name)+'/'+assetName;
    if(!asset||asset.browser_download_url!==download||!Number.isSafeInteger(asset.size)||asset.size<1||asset.size>maxBytes)throw Error('此版本缺少有效的在线更新包，请到 GitHub 下载 ZIP');
    return {repository:repo,version:v,url:expected,assetURL:download,assetSize:asset.size,available:compare(v,current)>0,notes:typeof raw.body==='string'?raw.body.slice(0,12000):'',publishedAt:raw.published_at||''};
  }
  function safePath(value){return typeof value==='string'&&value!=='dlsite-update-probe.json'&&/^(?:[A-Za-z0-9_-]+\.(?:js|json|html|css)|icons\/icon-(?:16|32|48|128)\.png)$/.test(value);}
  const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  async function unpack(raw,expected){
    if(raw?.format!==packageId||raw.schema!==1||raw.version!==expected.version||repository(raw.repository)!==repository(expected.repository))throw Error('更新包身份或版本不匹配');
    if(!Array.isArray(raw.files)||raw.files.length<5||raw.files.length>100)throw Error('更新包文件清单无效');
    const files=new Map();let total=0;
    for(const row of raw.files){
      if(!safePath(row.path)||files.has(row.path)||!Number.isSafeInteger(row.size)||row.size<0||row.size>8*1024*1024||typeof row.base64!=='string'||row.base64.length>12*1024*1024||!/^[A-Za-z0-9+/]*={0,2}$/.test(row.base64)||!/^\b[a-f0-9]{64}$/.test(row.sha256))throw Error('更新包包含非法文件或路径');
      const bytes=Uint8Array.from(atob(row.base64),x=>x.charCodeAt(0));total+=bytes.length;
      if(total>16*1024*1024||bytes.length!==row.size||hex(await crypto.subtle.digest('SHA-256',bytes))!==row.sha256)throw Error('文件校验失败：'+row.path);
      files.set(row.path,bytes);
    }
    for(const required of ['manifest.json','background.js','manager.html','shared.js','release-config.json','update-core.js','update-files.js','update-ui.js','release-updates.js'])if(!files.has(required))throw Error('更新包缺少必要文件：'+required);
    const manifest=JSON.parse(new TextDecoder().decode(files.get('manifest.json'))),config=JSON.parse(new TextDecoder().decode(files.get('release-config.json')));
    if(manifest.manifest_version!==3||manifest.name!=='DLsite同步三站收录标记多用途工具'||manifest.version!==raw.version||manifest.background?.service_worker!=='background.js'||repository(config.repository)!==repository(expected.repository))throw Error('更新包清单与发布信息不一致');
    return {files,manifest,version:raw.version};
  }
  return {packageId,assetName,maxBytes,version,compare,repository,release,safePath,unpack};
})();
