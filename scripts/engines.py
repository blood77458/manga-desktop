import requests,hashlib,zipfile,pathlib,concurrent.futures,shutil,json
pathlib.Path('.local').mkdir(exist_ok=True)
pins={'moss':'b359ed21a9e5c1aa23cd326c19dc1adcd53f50b035b8d3670e60e7c3d0dbaf9c','llama':'1cdabd064494ce60e818d11f43eef7898f0ac84f5bbfb867a8ef41d34624acd1'}
def fetch(args):
 name,repo,version,suffix=args
 r=requests.get('https://api.github.com/repos/'+repo+'/releases/tags/'+version).json()
 a=next(x for x in r['assets'] if x['name'].endswith(suffix))
 print(a['name'],a['digest'],flush=True)
 path=pathlib.Path('.local',name+'.zip')
 dest=pathlib.Path('runtime',name)
 dest.mkdir(parents=True,exist_ok=True)
 if not path.exists() or path.stat().st_size!=a['size']:
  with requests.get(a['browser_download_url'],stream=True,timeout=90) as res:
   res.raise_for_status()
   with open(path,'wb') as f:
    for chunk in res.iter_content(1024*1024):f.write(chunk)
 with open(path,'rb') as reader:
  if hashlib.file_digest(reader,'sha256').hexdigest()!=pins[name]:raise ValueError('engine checksum mismatch')
 with zipfile.ZipFile(path) as z:
  for i in z.namelist():
   p=pathlib.Path(i)
   if p.name in ['llama-server.exe','moss-server.exe'] or p.suffix.lower() in ['.dll','.txt','.md'] or 'license' in p.name.lower() or p.name=='NOTICE':
    if not i.endswith('/'):
     target=dest/p.name if p.suffix.lower() in ('.dll','.exe') or len(p.parts)<=2 else dest.joinpath(*p.parts[1:])
     target.parent.mkdir(parents=True,exist_ok=True)
     with z.open(i) as src,open(target,'wb') as dst:shutil.copyfileobj(src,dst)
 (dest/'release.json').write_text(json.dumps({k:a[k] for k in ['browser_download_url','size','digest']}))
 if name=='llama':
  license=requests.get('https://raw.githubusercontent.com/ggml-org/llama.cpp/b13465/LICENSE',timeout=30)
  license.raise_for_status()
  (dest/'LICENSE').write_bytes(license.content)
 print(name,'ready',flush=True)
with concurrent.futures.ThreadPoolExecutor() as pool:
 for fut in concurrent.futures.as_completed([pool.submit(fetch,x) for x in [('moss','AIGCPP/mossimage.cpp','v2.3.1','windows-cu13-x86_64.zip'),('llama','ggml-org/llama.cpp','b13465','win-vulkan-x64.zip')]]):
  fut.result()
