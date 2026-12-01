#!/usr/bin/env python3
"""Convert checksum-verified published extensions, retaining bundled data and attribution."""
import hashlib,json,pathlib,re,shutil,subprocess,sys,urllib.request,zipfile
from PIL import Image
root=pathlib.Path(__file__).resolve().parent
manifest=json.loads((root.parent.parent/'data/downloads.json').read_text())
subprocess.run([sys.executable,str(root/'generate-icons.py')],check=True)
for product,name,bundle in [('dual-subs','DualSubs','com.lwliann.dualsubs.ios.qa'),('lyricsync','LyricSync','com.lwliann.lyricsync.ios.qa')]:
 entry=next(x for x in manifest if x['product']==product and x.get('file'))
 dest=root/'SafariSources'/product;dest.mkdir(parents=True,exist_ok=True)
 archive=dest.parent/(product+'.zip')
 if not archive.exists(): urllib.request.urlretrieve(entry['file'],archive)
 assert archive.stat().st_size==entry['bytes'] and hashlib.sha256(archive.read_bytes()).hexdigest()==entry['sha256'],'Published extension integrity mismatch'
 with zipfile.ZipFile(archive) as z:
  assert sum(i.file_size for i in z.infolist()) < 400*1024*1024
  for item in z.infolist():
   path=(dest/item.filename).resolve()
   assert path.is_relative_to(dest.resolve()),'Unsafe ZIP entry'
   assert (item.external_attr >> 16 & 0o170000) != 0o120000,'Symlinks are not accepted'
  z.extractall(dest)
 source=next(dest.rglob('manifest.json')).parent
 m=json.loads((source/'manifest.json').read_text());m.pop('update_url',None)
 hubicon=Image.open(root/'Generated'/product/'Assets.xcassets/AppIcon.appiconset/icon.png')
 icons=dict(m.get('icons',{}));icons.update(m.get('action',{}).get('default_icon',{}))
 for size,filename in icons.items():hubicon.resize((int(size),int(size)),Image.Resampling.LANCZOS).save(source/filename)
 # Keep browser-specific changes in this derived iOS copy. Desktop release bytes remain immutable.
 if product=='dual-subs':
  m['permissions']=[p for p in m.get('permissions',[]) if p!='downloads']
  worker=source/m['background']['service_worker'];text=worker.read_text()
  needle='    chrome.downloads.download('
  assert needle in text
  text=text.replace(needle,"    if (!chrome.downloads?.download) { sendResponse({ok:false,error:'Use Safari download export'}); return; }\n"+needle)
  worker.write_text(text)
 else:
  # Include mobile YouTube; the existing OCR capture path reads the visible tab, not protected video pixels.
  for script in m.get('content_scripts',[]):
   script['matches']=sorted(set(script['matches']+['https://m.youtube.com/watch*']))
  # Limit the old broad host grant to actual YouTube and the packaged app's LWL services.
  m['host_permissions']=['https://*.youtube.com/*','https://*.supabase.co/*','https://api.pinyintiles.com/*','https://lwl-backend-mhgo.onrender.com/*']
 css='liann-ios.css'
 (source/css).write_text('''/* iPhone/iPad: keep the real controls touchable and within the visible viewport. */
 @media(max-width:800px){#ds-wrap{max-width:calc(100vw - 24px)!important;right:12px!important;left:auto!important}#ds-panel{max-width:calc(100vw - 24px)!important;max-height:70vh!important;overflow:auto!important}.ds-player-btn{min-width:44px;min-height:44px}}
 ''')
 for script in m.get('content_scripts',[]):
  if script.get('run_at')=='document_idle':script.setdefault('css',[]).append(css)
 (source/'manifest.json').write_text(json.dumps(m,indent=2)+'\n')
 (source/'LIANN-IOS-PROVENANCE.json').write_text(json.dumps({'product':product,'source':entry['sourceRepo'],'commit':entry['sourceCommit'],'sha256':entry['sha256'],'version':entry['version'],'status':'Safari iOS adaptation; real-device acceptance pending'},indent=2))
 tool='safari-web-extension-packager'
 if subprocess.run(['xcrun','--find',tool],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode:tool='safari-web-extension-converter'
 subprocess.run(['xcrun',tool,str(source),'--project-location',str(root/'SafariBuild'/name),'--app-name',name,'--bundle-identifier',bundle,'--swift','--ios-only','--copy-resources','--no-open','--no-prompt','--force'],check=True)
 for iconset in (root/'SafariBuild'/name).rglob('AppIcon.appiconset'):
  shutil.rmtree(iconset);shutil.copytree(root/'Generated'/product/'Assets.xcassets/AppIcon.appiconset',iconset)
 print('Prepared Safari iOS project:',name)
