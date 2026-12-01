import csv, re, json, collections, unicodedata
rows = list(csv.DictReader(open('planilla-mega.csv', encoding='utf-8-sig')))
ya = set(re.findall(r'MEGA \+ "(\d+)', open('/home/claude/tcc/motor/src/productos.js').read()))
def n(t): return unicodedata.normalize('NFD', t.lower()).encode('ascii','ignore').decode()
REGLAS = [
  ('regalos', r'whisky|vodka|vino\b|espumante|champagne|licor|gin\b|ron\b|mini brands|miniverse|capsula sorpresa|juguete|lego|muneca|peluche'),
  ('mascotas', r'\b(perro|gato|mascota|pet)\b'),
  ('bebe', r'\b(bebe|baby|infantil|nino|ninos|chupete|mamadera|cochecito)\b'),
  ('perfumes', r'perfume|\bedp\b|\bedt\b|parfum|body splash|body mist|colonia|eau de|fragancia|desodorante'),
  ('cabello', r'shampoo|champu|acondicionador|capilar|cabello|pelo\b|planchita|plancha de pelo|secador de pelo|secador|rizador|alisador|cepillo secador|tintura|keratina|barber|cortadora de pelo|maquina de cortar|trimmer|afeitadora|barba'),
  ('piel', r'almohadillas tonicas|gel de ducha|cushion|\bbase\b|body wash|toner pad|masajeador|serum|crema|facial|mascarilla|skin|toner|tonico|limpiador|protector solar|sunscreen|contorno|maquillaje|labial|base liquida|rimel|mascara de pestanas|esmalte|unas|cosmet|loción|locion|bálsamo|balsamo|exfoliante|ampolla|cleansing|cream|essence|retinol|niacinamida|colageno|hialuronico'),
  ('fitness', r'electroestimul|monitor cardiaco|gps deportivo|proteina|whey|creatina|shaker|balanza(?! digital comercial)|smartband|mancuerna|yoga|bicicleta(?! electrica)|caminadora|gimnasio|fitness'),
  ('regalos0', r'mini brands|miniverse|capsula sorpresa'),
  ('hogar', r'freidora|licuadora|cafetera|microondas|horno|aspiradora|ventilador|heladera|lavarropas|aire acondicionado|plancha a vapor|plancha de ropa|batidora|procesadora|olla|sarten|cocina|conservadora|bolsa termica|termo|tereré|terere|lampara|iluminacion|purificador|humidificador|hervidor|tostadora|sandwichera|parrilla|vaso termico|botella termica|cuchillo|exprimidor|mixer|robot aspirador|ventilador|estufa|calefactor|enfriador'),
  ('auto', r'automotriz|retroceso|para auto|multimedia receiver|multimidia|radio auto|compresor|subwoofer|parlante para auto|camara de auto|dash ?cam|cargador de auto|aspiradora de auto'),
  ('movilidad', r'scooter|moto electrica|monopatin|bicicleta electrica|patineta|hoverboard'),
  ('tv', r'smart tv|\btv\b|televisor|tv box|tv stick|fire tv|fire stick|receptor fta|smart screen|proyector|chromecast|streaming'),
  ('audio', r'auricular|audifono|earbuds|speaker|parlante|soundbar|caja de sonido|microfono|walkie|partybox|tocadiscos|radio'),
  ('tecno', r'.'),
]
def categoria(nombre):
    t = n(nombre)
    for c, rx in REGLAS:
        if re.search(rx, t): return c.rstrip('0')
filas = []; vistos = set()
for r in rows:
    m = re.search(r'C[oó]d:\s*(\d+)', r['descripcion'])
    if not m: continue
    cod = m.group(1)
    costo = round(int(r['precio']) / 1.2)
    if cod in ya or cod in vistos: continue
    vistos.add(cod)
    filas.append([cod, r['nombre'].strip(), categoria(r['nombre']), costo, r['foto1']])
print(len(filas), collections.Counter(f[2] for f in filas).most_common())
for c in ('mascotas','bebe','fitness','hogar','cabello'):
    print(c, [f[1][:45] for f in filas if f[2]==c][:6])
# Los productos que ya estaban quedan en el mismo orden (su N° en la tienda no cambia); los nuevos van al final.
import os
previo = []
if os.path.exists('/home/claude/tcc/motor/src/mega.js'):
    previo = re.findall(r'^  \["(\d+)"', open('/home/claude/tcc/motor/src/mega.js').read(), re.M)
orden = {c: i for i, c in enumerate(previo)}
filas.sort(key=lambda f: orden.get(f[0], len(previo)))
# Los que se agregaron a mano (no vienen en la planilla) se conservan
if previo:
    viejos = {json.loads(l.strip().rstrip(','))[0]: json.loads(l.strip().rstrip(',')) for l in open('/home/claude/tcc/motor/src/mega.js') if l.startswith('  [')}
    tengo = {f[0] for f in filas}
    filas += [viejos[c] for c in previo if c not in tengo]
    filas.sort(key=lambda f: orden.get(f[0], len(previo)))
js = ['// ============================================================',
      '//  CATÁLOGO DE MEGA ELETRÔNICOS (importado de planilla-kits.csv)',
      '// ============================================================',
      '//  [código de Mega, nombre, categoría de la tienda, costo de referencia, foto]',
      '//  El motor lee precio y stock en vivo de cada página; el costo de acá solo se usa',
      '//  hasta la primera lectura. Los productos nuevos se agregan SIEMPRE al final.',
      'export const MEGA_CATALOGO = [']
js += ['  ' + json.dumps(f, ensure_ascii=False) + ',' for f in filas]
js.append('];')
open('/home/claude/tcc/motor/src/mega.js','w').write('\n'.join(js) + '\n')
