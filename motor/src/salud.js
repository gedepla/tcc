// Clasificación de Salud por para qué sirve (sin imports: la usan tiendas.js y sueltos.js)
// Salud (01/01/2027): "Todo lo que sea ingerible tiene que ir en salud" y nunca mezclado con tecnología.
// Subcategorías por el nombre, porque la tienda no las separa. Medicamentos (con o sin receta) no entran:
// solo vitaminas, minerales y suplementos.
const MEDICAMENTO = /\b(ibuprofen|paracetamol|acetaminof|diclofenac|naproxen|dipiron|aspirin|[aá]cido acetilsalic|amoxicil|azitromic|ciproflox|antibi[oó]tic|omeprazol|pantoprazol|ranitid|loratad|cetiriz|desloratad|fexofenad|sildenafil|tadalafil|viagra|cialis|minoxidil|finasterid|dexametas|prednis|betametas|metformin|losartan|enalapril|atorvastat|ketorolac|tramadol|clonazep|alprazol|diazep|orlistat|domperid|loperamid|simeticon|antiacid|antigripal|analg[eé]sic|jarabe para la tos|descongestion|ung[uü]ento|pomada)/i;
const NO_INGERIBLE = /\b(aceite esencial|essential oil|pure essential|difusor|crema|lo[cç]i[oó]n|serum|s[eé]rum|shampoo|champ[uú]|gel (de|para)|roll ?on|spray nasal|parche|term[oó]metro|tensi[oó]metro|shaker|botella|vaso|toalla|guante|cintur[oó]n|faja|rodillera|mu[nñ]equera)\b/i;
// Por para qué sirve (pedido de Gerardo, 01/01/2027: "biotina es para el cabello y las uñas... vitamina C es para la defensa").
const SALUD_PARA = [
  ["vit-ninos", /\b(kids?|ni[nñ]os?|ni[nñ]as?|infantil|children|child|junior|toddler|beb[eé]s?)\b/i],
  ["peso", /(quemador|burner|garcinia|\bcla\b|termog[eé]n|thermo|keto|carnitin|adelgaz|saciedad|detox|chitosan|quitosano|berberin|cromo|chromium|\bglucosa\b|\bglucose\b)/i],
  ["suplementos", /(whey|prote[ií]n|creatin|\bbcaa|glutamin|pre.?entreno|pre.?workout|amino|ornithin|arginin|\bmass\b|gainer|beta.?alanin|hydration|hidrataci[oó]n|electrol|isolate|case[ií]n|\bbarra|\bbar\b|muffin|cookie|galleta|\bhmb\b|citrulin)/i],
  ["mujer", /(prenatal|embaraz|pregnan|women|mujer|femin|menopaus|cranberry|ar[aá]ndano|\bhierro\b|\biron\b|[aá]cido f[oó]lico|folic|\bcycle\b)/i],
  ["vit-hombre", /(\bmen'?s\b|\bman\b|hombre|masculin|pr[oó]stat|saw palmetto|testoster|tongkat|\bmaca\b|horny goat|\btesto)/i],
  ["huesos", /(articula|joint|glucosam|condroit|\bmsm\b|cart[ií]lag|tipo ii|type ii|\buc-?ii\b|calci|osteo|hueso|\bbone|\bk2\b|c[uú]rcuma|turmeric|curcumin)/i],
  ["cabello-unas", /(biotin|keratin|hair|cabello|u[nñ]as|nails|\bskin\b|\bpiel\b|col[aá]gen|collagen|hialur|hyaluron|silicio|silicon)/i],
  ["corazon", /(omega|fish oil|aceite de pescado|krill|coq ?10|\bq10|ubiquin|colester|cholester|heart|coraz|\bajo\b|garlic|beet|remolacha|nattokin)/i],
  ["sueno", /(melaton|ashwagand|5-htp|sleep|sue[nñ]o|valerian|theanin|teanin|\bcalm|magnesi|\bgaba\b|tript[oó]f|tryptoph|passiflor|stress|estr[eé]s)/i],
  ["digestion", /(probi[oó]tic|prebi[oó]tic|acidophilus|digest|fibra|fiber|psyllium|\benzim|\benzym|vinegar|vinagre|zeolit|\baloe|colon|ginger|jengibre|gases|papaya)/i],
  ["memoria", /(ginkgo|memor|focus|\bbrain|cerebr|lion'?s mane|melena de le[oó]n|fosfatidil|phosphatidyl|nootrop|lute[ií]na|lutein|zeaxant|\bojos\b|\beye)/i],
  ["defensas", /(vitamin[a]? c\b|\bc-?1000|\bzinc|\bzn\b|equin[aá]c|echinac|prop[oó]leo|propolis|elderberry|sa[uú]co|immun|inmun|defens|vitamin[a]? d3?\b|\bd3\b|quercetin|\bselen|colostr|or[eé]gano|oregano)/i],
  ["energia", /(complejo b|b-?complex|\bb-?12\b|\bb6\b|ginseng|energ|guaran|\bnad\b|nmn|resveratrol|spirulina|espirulina|moringa|chlorella|clorela|cafe[ií]na|caffeine|shilajit)/i],
  ["multi", /(multi|one a day|centrum|a-z|a to z)/i],
];
export function clasificarSalud(n) {
  if (MEDICAMENTO.test(n) || NO_INGERIBLE.test(n)) return null;
  for (const [c, re] of SALUD_PARA) if (re.test(n)) return c;
  return "longevidad";
}

