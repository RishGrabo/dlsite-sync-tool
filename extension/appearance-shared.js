globalThis.DLA=(()=>{
 const themes={
  forest:{label:'森林绿',accent:'#168363',page:'#eff5f0',panel:'#ffffff',ink:'#193d30'},
  sakura:{label:'樱花粉',accent:'#bc557d',page:'#fff1f5',panel:'#fffafd',ink:'#583344'},
  ocean:{label:'海盐蓝',accent:'#2674ba',page:'#eef5fc',panel:'#ffffff',ink:'#243c58'},
  lavender:{label:'鸢尾紫',accent:'#8061b4',page:'#f3effb',panel:'#ffffff',ink:'#403452'},
  amber:{label:'琥珀橙',accent:'#b97520',page:'#fff6e6',panel:'#fffdf7',ink:'#584125'},
  ruby:{label:'石榴红',accent:'#b84953',page:'#fff2ef',panel:'#fffaf8',ink:'#572e33'},
  midnight:{label:'午夜蓝',accent:'#75b5e9',page:'#111c2d',panel:'#1b2a40',ink:'#e1ecf7'},
  graphite:{label:'石墨黑',accent:'#bdacd9',page:'#1b1a20',panel:'#28262f',ink:'#eee8f3'}
 };
 const localImage=v=>typeof v==='string'&&v.length<=6000000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:'';
 const defaults={theme:'forest',...themes.forest,background:'',wideBackground:'',icon:'',wallpaperOpacity:75,panelOpacity:88,cardOpacity:65,blur:0,cardSize:136,gap:8,uiScale:100,iconSize:32,radius:9,coverFit:'contain',ratio:'4/3',wallpaperFit:'cover',minimal:false,focus:false,lensScale:2,pageSize:100,allowR18:false};
 const num=(v,a,b,f)=>Number.isFinite(Number(v))?Math.max(a,Math.min(b,Number(v))):f;
 const color=(v,f)=>/^#[a-f0-9]{6}$/i.test(v||'')?v:f;
 function normalize(raw={}){
  const out={...defaults};out.theme=Object.hasOwn(themes,raw.theme)?raw.theme:'custom';
  for(const k of ['accent','page','panel','ink'])out[k]=color(raw[k],defaults[k]);
  for(const k of ['background','wideBackground','icon'])out[k]=localImage(raw[k]);
  for(const [k,a,b]of [['wallpaperOpacity',0,100],['panelOpacity',0,100],['cardOpacity',0,100],['blur',0,20],['cardSize',88,320],['gap',0,40],['uiScale',75,150],['iconSize',20,72],['radius',0,28],['lensScale',1.5,4]])out[k]=num(raw[k]??defaults[k],a,b,defaults[k]);
  for(const k of ['minimal','focus','allowR18'])out[k]=raw[k]===true;
  const pageSize=Number(raw.pageSize??defaults.pageSize);out.pageSize=Number.isInteger(pageSize)&&pageSize>=1&&pageSize<=50000?pageSize:defaults.pageSize;
  out.coverFit=['contain','cover'].includes(raw.coverFit)?raw.coverFit:'contain';
  out.ratio=['4/3','1/1','3/4','16/9'].includes(raw.ratio)?raw.ratio:'4/3';
  out.wallpaperFit=['cover','contain','repeat'].includes(raw.wallpaperFit)?raw.wallpaperFit:'cover';
  return out;
 }
 return {themes,defaults,normalize,localImage};
})();
