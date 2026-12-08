"""Build reproducible installation ZIP + validated in-browser update bundle (stdlib only)."""
from pathlib import Path
import argparse,base64,hashlib,json,re,zipfile

ROOT=Path(__file__).resolve().parents[1]
def build(repository='',tag=None,allow_unconfigured=False):
    if not repository and not allow_unconfigured:raise ValueError('Set --repository owner/repo, or --allow-unconfigured for a preview only')
    if repository and (not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}',repository) or '..' in repository):raise ValueError('Invalid GitHub repository')
    source=ROOT/'extension';manifest=json.loads((source/'manifest.json').read_text(encoding='utf-8'));version=manifest['version']
    if not re.fullmatch(r'\d+(?:\.\d+){2,3}',version) or any(int(x)>65535 for x in version.split('.')):raise ValueError('Invalid Chrome version')
    if tag and tag!='v'+version:raise ValueError('Tag and manifest version disagree')
    changes=json.loads((source/'changelog.json').read_text(encoding='utf-8'))
    if changes[0]['version']!=version:raise ValueError('Newest changelog must match manifest version')
    files={}
    for p in sorted(source.rglob('*')):
        if not p.is_file():continue
        name=p.relative_to(source).as_posix()
        if name=='dlsite-update-probe.json':raise ValueError('Remove stale updater probe before building')
        if re.fullmatch(r'(?:[A-Za-z0-9_-]+\.(?:js|json|html|css)|icons/icon-(?:16|32|48|128)\.png)',name):files[name]=p.read_bytes()
        elif p.suffix.lower()!='.md':raise ValueError('Unexpected extension file: '+name)
    files['release-config.json']=(json.dumps({'repository':repository,'channel':'stable'},indent=2)+'\n').encode()
    for name,data in files.items():
        if name.endswith('.json'):json.loads(data)
    bundle={'format':'dlsite-sync-tool','schema':1,'version':version,'repository':repository,'files':[{'path':name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest(),'base64':base64.b64encode(data).decode('ascii')} for name,data in files.items()]}
    dist=ROOT/'dist';dist.mkdir(exist_ok=True);build_dir=ROOT/'build';build_dir.mkdir(exist_ok=True)
    package=dist/f'dlsite-sync-tool-{version}.zip'
    with zipfile.ZipFile(package,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        entries={**{'extension/'+name:data for name,data in files.items()},**{name:(ROOT/name).read_bytes() for name in ['README.md','LICENSE','CHANGELOG.md','CONTRIBUTING.md','SECURITY.md']},**{p.relative_to(ROOT).as_posix():p.read_bytes() for p in (ROOT/'docs').rglob('*') if p.is_file()}}
        for name,data in sorted(entries.items()):
            info=zipfile.ZipInfo(name,(2026,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16;z.writestr(info,data)
    with zipfile.ZipFile(package) as z:
        if z.testzip():raise ValueError('Corrupt archive')
    update=dist/'extension-update.json';update.write_text(json.dumps(bundle,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    if update.stat().st_size>24*1024*1024:raise ValueError('Update bundle too large')
    checksums=''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in [package,update]);(dist/'SHA256SUMS.txt').write_text(checksums,encoding='utf-8')
    notes='# '+version+' · '+changes[0]['title']+'\n\n'+''.join('- '+s+'\n' for s in changes[0]['changes'])+'\n安装：下载 ZIP，解压后加载 extension 文件夹。已有用户可在扩展内检查更新；手动升级请覆盖原目录并刷新。\n'
    (build_dir/'release-notes.md').write_text(notes,encoding='utf-8')
    return {'version':version,'repository':repository or '(unconfigured preview)','files':len(files),'zip':str(package)}

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--repository',default='');parser.add_argument('--tag');parser.add_argument('--allow-unconfigured',action='store_true');args=parser.parse_args()
    print(json.dumps(build(args.repository,args.tag,args.allow_unconfigured),ensure_ascii=False))
