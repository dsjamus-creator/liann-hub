#!/usr/bin/env python3
"""Size the existing Hub icons for Xcode; never replace the approved artwork."""
import base64, io, json, pathlib, re
from PIL import Image, ImageDraw, ImageFont
root=pathlib.Path(__file__).resolve().parent
hub=root.parent.parent
fonts=[pathlib.Path('/System/Library/Fonts/PingFang.ttc'),pathlib.Path('/System/Library/Fonts/STHeiti Medium.ttc'),pathlib.Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')]
font=next((f for f in fonts if f.exists()),None)
apps=json.loads((root/'catalogue.json').read_text())+[{'id':'dual-subs','icon':'dual-subs-icon.svg'},{'id':'lyricsync','icon':'lyricsync-icon.svg'}]
for app in apps:
 icon=app['icon']; canvas=Image.new('RGB',(1024,1024),'#304f40')
 if icon=='hub': source=Image.open(hub/'assets/icons/icon-512.png').convert('RGBA')
 elif icon.endswith('.svg'):
  svg=(hub/'assets'/icon).read_text();m=re.search(r'data:image/[^;]+;base64,([A-Za-z0-9+/=]+)',svg)
  if not m: raise RuntimeError('Hub icon did not contain the expected original raster: '+icon)
  source=Image.open(io.BytesIO(base64.b64decode(m[1]))).convert('RGBA')
 else:
  if not font: raise RuntimeError('A CJK system font is needed to preserve the Hub glyph: '+icon)
  source=Image.new('RGBA',(1024,1024));draw=ImageDraw.Draw(source);face=ImageFont.truetype(str(font),650)
  draw.text((512,512),icon,font=face,fill='#fbf6ee',anchor='mm')
 source=source.resize((1024,1024),Image.Resampling.LANCZOS);canvas.paste(source,(0,0),source)
 folder=root/'Generated'/app['id']/'Assets.xcassets'/'AppIcon.appiconset';folder.mkdir(parents=True,exist_ok=True)
 canvas.save(folder/'icon.png');(folder/'Contents.json').write_text(json.dumps({'images':[{'filename':'icon.png','idiom':'universal','platform':'ios','size':'1024x1024'}],'info':{'author':'xcode','version':1}}))
print('Preserved and sized '+str(len(apps))+' existing Hub icons.')
