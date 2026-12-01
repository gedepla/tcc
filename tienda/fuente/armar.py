import json, re, urllib.request
base=open('/home/claude/skin/base.html').read()
js=open('/home/claude/skin/tienda.js').read()
z=json.load(open('/home/claude/skin/zonas.json'))
resp=open('/home/claude/skin/respaldo.csv').read()
js=js.replace('__RESPALDO__', json.dumps(resp, ensure_ascii=False)).replace('__ZONAS__', json.dumps(z, ensure_ascii=False))
open('/home/claude/skin/index.html','w').write(base.replace('__TIENDA__', js))
print('ok', len(base)+len(js))
