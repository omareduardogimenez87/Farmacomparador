const { SITIOS } = require('./sitios');

// "Ibuprofeno 400mg" y "IBUPROFENO 400 MG" tienen que poder compararse:
// se pasa todo a minúsculas y se quitan los acentos.
function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

// Algunos buscadores devuelven productos que no tienen nada que ver.
// Devuelve 2 si el producto contiene todas las palabras buscadas, 1 si contiene
// solo algunas (por ejemplo "Actron 400" cuando se buscó "ibuprofeno 400") y
// 0 si hay que descartarlo. Los números (400, 50) son obligatorios, y "50" no
// vale como coincidencia dentro de "500".
// "1 litro", "1 L", "1lt", "1 lts" y "1000 ml" son lo mismo: se pasan todas a "1l".
// Igual con los pesos: "500 g", "500 gr" y "0,5 kg" pasan a "0.5kg".
const UNIDADES = [
  [/(\d+(?:\.\d+)?)\s*(?:mililitros?|ml|cc|cm3)\b/g, 1 / 1000, 'l'],
  [/(\d+(?:\.\d+)?)\s*(?:litros?|lts?|l)\b\.?/g, 1, 'l'],
  [/(\d+(?:\.\d+)?)\s*(?:gramos?|grs?|g)\b\.?/g, 1 / 1000, 'kg'],
  [/(\d+(?:\.\d+)?)\s*(?:kilos?|kgs?)\b\.?/g, 1, 'kg'],
];

function normalizarMedidas(texto) {
  let t = texto.replace(/(\d),(\d)/g, '$1.$2');
  for (const [patron, factor, unidad] of UNIDADES) {
    t = t.replace(patron, (_, cantidad) => ` ${Number((Number(cantidad) * factor).toFixed(4))}${unidad} `);
  }
  return t.replace(/\s+/g, ' ').trim();
}

// ---------- Rendimiento: precio por litro, kilo o metro ----------
// "Papel 4 x 30 mts" son 120 metros; "Pack x 6 de 1,5 l" son 9 litros.
// Así se compara lo que rinde cada peso y no solo el precio del paquete.
const METROS = /(\d+(?:\.\d+)?)\s*(?:metros?|mts?|m)\b\.?/g;
const ENVASES = '(?:rollos?|unidades|unid|un|u|latas?|botellas?|sachets?|paquetes?|packs?|sobres?)';

// Productos que se comparan por unidad: rollos de cocina por paño, pañales, toallitas...
// [palabra sin acentos (singular y plural), nombre para mostrar]
const CONTABLES = [
  ['panos?', 'paño'], ['panal(?:es)?', 'pañal'], ['toallitas?', 'toallita'], ['servilletas?', 'servilleta'],
  ['saquitos?', 'saquito'], ['(?:capsulas?|caps)', 'cápsula'], ['(?:comprimidos?|comp)', 'comprimido'],
];
const HOJA_TRIPLE = /hoja\s*triple|triple\s*hoja/;
const HOJA_DOBLE = /hoja\s*doble|doble\s*hoja|\bdh\b/;

function conteoTotal(t) {
  for (const [palabra, unidad] of CONTABLES) {
    if (!new RegExp(`\\b${palabra}\\b`).test(t)) continue;
    // "40 paños", "x 200 paños" o, si el número no está pegado, "x 70 un" / "50 unidades".
    const pegado = t.match(new RegExp(`(\\d+)\\s*${palabra}\\b`));
    const suelto = t.match(/\bx\s*(\d+)\s*(?:un|u|unidades)?\b(?!\s*(?:cm|mm|m|l|kg|g|ml|cc)\b)/) || t.match(/\b(\d+)\s*(?:unidades|un|u)\b/);
    const encontrado = pegado || suelto;
    const cantidad = encontrado && Number(encontrado[1]);
    if (!cantidad) return null;
    // "Ibupirac 600 cápsula blanda": ese 600 son miligramos, no 600 cápsulas.
    if ((unidad === 'cápsula' || unidad === 'comprimido') && cantidad > 120) return null;
    let veces = 1;
    if (pegado && unidad === 'paño') {
      // "3 x 50 paños" son 150. "40 paños 3 u" son 3 rollos de 40. Pero "120 paños 3 u"
      // suele ser el total del paquete (3 rollos de 40): de 100 paños para arriba no se multiplica.
      const por = t.match(new RegExp(`(\\d+)\\s*x\\s*${cantidad}\\s*${palabra}`));
      const rollos = t.match(/\b(\d+)\s*(?:rollos?|unidades|un|u)\b/);
      const n = Number((por || rollos || [])[1]);
      if (por && n >= 2 && n <= 24) veces = n;
      else if (n >= 2 && n <= 24 && cantidad < 100) veces = n;
    }
    const hojas = unidad === 'paño' && HOJA_TRIPLE.test(t) ? 3 : unidad === 'paño' && HOJA_DOBLE.test(t) ? 2 : 1;
    return { unidad, total: cantidad * veces, hojas };
  }
  return null;
}

// ---------- Dosis de los medicamentos ----------
// "Ibuprofeno 400 mg", "Ibu 400 | 20 comprimidos" o "Ibupirac 600 cápsula blanda":
// el precio por comprimido solo se compara entre la misma dosis.
const DOSIS_HABITUALES = new Set([5, 10, 20, 25, 40, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 600, 750, 800, 875, 1000]);
function dosisDe(nombre) {
  const t = normalizar(nombre).replace(/(\d),(\d)/g, '$1.$2');
  const mg = t.match(/(\d+(?:\.\d+)?)\s*mg\b/);
  if (mg) return Number(mg[1]);
  // "Tafirol 1 g": un gramo son 1000 mg.
  const gramos = t.match(/(?<![\d.])([12](?:\.\d+)?)\s*(?:g|gr|grs|gramos?)\b/);
  if (gramos) return Number(gramos[1]) * 1000;
  for (const m of t.matchAll(/(?<!x\s*)(?<![\d.])(\d{3,4})(?![\d.])(?!\s*(?:ml|cc|g|gr|grs|l|kg|m|u|un|unid|unidades|%))/g)) {
    if (DOSIS_HABITUALES.has(Number(m[1]))) return Number(m[1]);
  }
  return null;
}

function medidaTotal(nombre) {
  const t = normalizarMedidas(normalizar(nombre)).replace(METROS, (_, n) => ` ${Number(n)}m `).replace(/\s+/g, ' ');
  const porUnidad = conteoTotal(t);
  if (porUnidad) return porUnidad;
  const medida = t.match(/(\d+(?:\.\d+)?)(l|kg|m)\b/);
  if (!medida) return null;
  const cantidad = Number(medida[1]);
  const unidad = medida[2];
  // En una zapatilla eléctrica el largo del cable no es lo que se compra: no va por metro.
  if (unidad === 'm' && /\btomas?\b|zapatilla|multitoma|\busb\b/.test(t)) return null;
  const numero = `${medida[1].replace('.', '\\.')}${unidad}`;
  const multiplicadores = [
    // "Elvive Reparación Total 5 x 400 ml" no es un pack de 5: "Total 5" es el nombre de la línea.
    new RegExp(`(?<!total\\s)(\\d+)\\s*x\\s*${numero}\\b`),
    new RegExp(`${numero}\\s*x\\s*(\\d+)\\b(?!\\s*(?:cm|mm|m|l|kg|g|ml|cc)\\b|[.,]\\d)`),
    new RegExp(`\\b(?:x\\s*)?(\\d+)\\s*${ENVASES}\\b`),
    /\bpack\s*(?:x\s*)?(\d+)\b/,
  ];
  let veces = 1;
  for (const patron of multiplicadores) {
    const m = t.match(patron);
    const n = m && Number(m[1]);
    // Más de 24 suele ser la caja para comercios ("100 ml x 36 un"), no lo que se vende.
    if (n >= 2 && n <= 24) { veces = n; break; }
  }
  // En el papel, la hoja doble o triple rinde más que la simple a igual metraje.
  const hojas = unidad === 'm' && HOJA_TRIPLE.test(t) ? 3 : unidad === 'm' && HOJA_DOBLE.test(t) ? 2 : 1;
  const total = cantidad * veces;
  if (!(total > 0)) return null;
  return { unidad, total, hojas };
}

// Palabras que no dicen qué producto es: no se exigen.
const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'para', 'con', 'y', 'en', 'x', 'a', 'por', 'un', 'una', 'al']);

// Formas distintas de decir lo mismo. "dama" encuentra "mujer", pero no "niña".
const GRUPOS_DE_SINONIMOS = [
  ['dama', 'damas', 'mujer', 'mujeres', 'femenino', 'femenina', 'fem', 'femme', 'female', 'women', 'womens', 'woman', 'wmns', 'wmn', 'lady', 'ladies'],
  ['hombre', 'hombres', 'caballero', 'caballeros', 'masculino', 'masculina', 'masc', 'male', 'men', 'mens', 'man', 'varon'],
  ['nino', 'ninos', 'nina', 'ninas', 'kids', 'infantil', 'junior', 'jr', 'nene', 'nena'],
  ['zapatilla', 'zapatillas', 'sneaker', 'sneakers'],
  ['remera', 'remeras', 'camiseta', 'camisetas', 't-shirt', 'tshirt'],
  ['buzo', 'buzos', 'hoodie', 'sudadera'],
];
const SINONIMOS = new Map();
for (const grupo of GRUPOS_DE_SINONIMOS) for (const palabra of grupo) SINONIMOS.set(palabra, grupo);

// Palabras que nombran cosas distintas: "zapatillas" puede ser calzado o un alargue.
// Si los resultados traen de los dos, la app pregunta cuál se busca. La opción elegida
// agrega una palabra ("calzado") que se reconoce por las pistas de cada sentido, aunque
// el nombre del producto no la diga.
// Pañales para adultos y para niños más grandes (juveniles, de agua): todo lo demás es de bebé.
// "Comodín Anatómico Juvenil" es de niños aunque diga anatómico.
const PANAL_ADULTO = /^(?![\s\S]*juvenil)[\s\S]*(?:adult|\btena\b|comodin|plenitud|cotidian|incontinen|unisex|anatomic|\brectos?\b|\bslip\b)/;
const PANAL_NINOS = /juvenil|junior|little swimmers|traje de bano|splashers|para agua|\bninos?\b|goodnites|entrenamiento/;
const PANAL_BEBE = new RegExp(`^(?![\\s\\S]*(?:${PANAL_ADULTO.source}))(?![\\s\\S]*(?:${PANAL_NINOS.source}))`);

const SENTIDOS = [
  { palabra: /^panal(es)?$/, pregunta: '¿Para quién son los pañales?', opciones: [
    { texto: 'Bebé', clave: 'bebe', pistas: PANAL_BEBE },
    { texto: 'Niños', clave: 'ninos', pistas: PANAL_NINOS },
    { texto: 'Adulto', clave: 'adulto', pistas: PANAL_ADULTO },
  ] },
  { palabra: /^zapatillas?$/, pregunta: '¿Qué zapatillas buscás?', opciones: [
    { texto: 'Para calzar', clave: 'calzado', pistas: /\btalle|\bt\d{2}\b|cuero|gamuza|lona|running|urbana|deportiv|trekking|sneaker|seguridad|nike|adidas|puma|topper|fila|reebok|ombu|hombre|mujer|nin[oa]s?\b|calzado/ },
    { texto: 'Eléctrica (alargue)', clave: 'electrica', pistas: /electric|tomas?\b|multitoma|\busb|220\s*v|\d+\s*w\b|enchufe|alargue|prolongador|estabilizador|candela|berelec/ },
  ] },
  { palabra: /^protector(es)?$/, pregunta: '¿Qué protector buscás?', opciones: [
    { texto: 'Solar', clave: 'solar', pistas: /solar|\bfps|\bspf|sol\b/ },
    { texto: 'Diario (femenino)', clave: 'diario', pistas: /diario|femenin|lady soft|carefree|always|kotex|calipso|nosotras/ },
    { texto: 'Pantalla o celular', clave: 'pantalla', pistas: /pantalla|vidrio|templado|celular|iphone|samsung|motorola|xiaomi|hidrogel|film/ },
  ] },
  { palabra: /^jabon(es)?$/, pregunta: '¿Qué jabón buscás?', opciones: [
    { texto: 'De tocador o manos', clave: 'tocador', pistas: /tocador|manos|glicerina|corporal|facial|antibacterial|dove|lux|rexona|nivea|protex|plusbelle|palmolive|neutro/ },
    { texto: 'Para la ropa', clave: 'ropa', pistas: /\bropa|lavarropas|en polvo|matic|skip|\bala\b|\bace\b|ariel|drive|zorro|federal|ropita|baja espuma/ },
  ] },
  { palabra: /^cepillos?$/, pregunta: '¿Qué cepillo buscás?', opciones: [
    { texto: 'De dientes', clave: 'dental', pistas: /dient|dental|oral-?b|colgate|sensodyne|interdental/ },
    { texto: 'Para el pelo', clave: 'pelo', pistas: /pelo|cabello|peinar|desenred|alisador|secador|raqueta/ },
  ] },
  { palabra: /^crema$/, pregunta: '¿Qué crema buscás?', opciones: [
    { texto: 'Para la piel', clave: 'piel', pistas: /piel|corporal|facial|manos|hidratante|antiarrugas|nivea|dove|cerave|pond|hinds|\bspf/ },
    { texto: 'De leche (cocina)', clave: 'cocina', pistas: /de leche|culinaria|cocina|batir|la serenisima|tregar|milkaut/ },
  ] },
];
// "calzado" -> sus pistas, solo cuando también se buscó "zapatillas".
function sentidoDe(palabra, palabras) {
  for (const sentido of SENTIDOS) {
    if (!palabras.some((p) => sentido.palabra.test(p))) continue;
    const opcion = sentido.opciones.find((o) => o.clave === palabra);
    if (opcion) return opcion;
  }
  return null;
}

// Una palabra coincide si aparece ella, su singular o un sinónimo. Las muy cortas
// ("men", "jr") tienen que aparecer como palabra entera: "complemento" no es "men".
function coincidePalabra(texto, palabra) {
  const alternativas = SINONIMOS.get(palabra) || [palabra];
  return alternativas.some((alt) => {
    if (alt.length <= 4) return new RegExp(`(?<![a-z0-9])${alt.replace(/[-]/g, '\\-')}(?![a-z0-9])`).test(texto);
    return variantes(alt).some((v) => texto.includes(v));
  });
}

// "remera de dama talle s" -> { sinTalle: "remera de dama", talle: "S" }.
function separarTalle(consulta) {
  const encontrado = consulta.match(/\btalles?\s+([a-z0-9]{1,4}(?:\s*\+)?)(?![a-z0-9])/i);
  if (!encontrado) return { sinTalle: consulta, talle: null };
  return { sinTalle: consulta.replace(encontrado[0], ' ').replace(/\s+/g, ' ').trim(), talle: encontrado[1].replace(/\s+/g, '').toUpperCase() };
}

const esNumero = (palabra) => /^\d+$/.test(palabra);
const esMedida = (palabra) => /^\d+(?:\.\d+)?(?:l|kg)$/.test(palabra);

// Devuelve 3 si el producto tiene todas las palabras buscadas y su nombre empieza con
// la primera ("Leche Descremada" para "leche", y no "Alfajor de dulce de leche"),
// 2 si tiene todas, 1 si tiene solo algunas (por ejemplo "Actron 400" cuando se buscó
// "ibuprofeno 400") y 0 si hay que descartarlo. Números y medidas (400, 1l, 500g)
// son obligatorios, y "50" no vale como coincidencia dentro de "500".
function relevancia(producto, palabras) {
  const texto = normalizarMedidas(normalizar(`${producto.nombre} ${producto.marca} ${producto.palabrasClave || ''} ${palabrasDeLaDireccion(producto.url)}`));
  const obligatorias = palabras.filter((p) => esNumero(p) || esMedida(p));
  const textos = palabras.filter((p) => !esNumero(p) && !esMedida(p) && !PALABRAS_VACIAS.has(p));

  const tiene = (valor) => new RegExp(`(?<![\\d.])${valor.replace('.', '\\.')}(?![\\d.])`).test(texto);
  if (!obligatorias.every(tiene)) return 0;

  const aciertos = textos.filter((palabra) => {
    const sentido = sentidoDe(palabra, palabras);
    // Las pistas se buscan en el nombre: las categorías de las tiendas ("Bebés y Niños") confunden.
    return sentido ? sentido.pistas.test(normalizar(producto.nombre)) : coincidePalabra(texto, palabra);
  }).length;
  if (aciertos === textos.length) {
    // "zapatillas calzado": primero lo que de verdad es una zapatilla ("Zapatilla de
    // Seguridad..."), después los accesorios ("Limpiador para Zapatillas").
    const principales = textos.filter((p) => !sentidoDe(p, palabras));
    if (principales.length === 1 && principales.length < textos.length && !obligatorias.length) {
      const nombre = normalizar(producto.nombre).trim();
      return variantes(principales[0]).some((v) => nombre.startsWith(v)) ? 3 : 2;
    }
    // Solo para búsquedas de una palabra ("leche"): en las más largas ("ibuprofeno
    // 400") muchas tiendas ponen la marca primero y manda el precio.
    if (textos.length !== 1 || obligatorias.length) return 2;
    // Va después solo si la palabra aparece como ingrediente o sabor de otro producto:
    // "Alfajor de dulce de leche" o "Galletitas con leche". "Actron 400 | Ibuprofeno"
    // sigue siendo ibuprofeno aunque el nombre empiece por la marca.
    const nombre = normalizar(producto.nombre).trim();
    if (variantes(textos[0]).some((v) => nombre.startsWith(v))) return 3;
    const comoIngrediente = variantes(textos[0]).some((v) => new RegExp(`\\b(?:de|del|con|sabor|para|al)\\s+(?:[a-z]+\\s+)?${v}`).test(nombre));
    return comoIngrediente ? 2 : 3;
  }
  return aciertos > 0 || obligatorias.length > 0 ? 1 : 0;
}

// Algunas tiendas nombran los productos sin decir qué son ("1300 Waterproof 4E" en
// New Balance), pero la dirección sí lo dice: /hombre-zapatillas-N1T000045080031.html
function palabrasDeLaDireccion(url) {
  try {
    return decodeURIComponent(new URL(url).pathname).replace(/\.html?$/, '').replace(/[-_/]+/g, ' ');
  } catch {
    return '';
  }
}

// "zapatillas" tiene que encontrar "Zapatilla Topper" y "botines" a "Botín Nike":
// se prueba la palabra tal cual, sin la "s" final y sin el "es" final.
function variantes(palabra) {
  return [palabra, palabra.replace(/s$/, ''), palabra.replace(/es$/, '')].filter((v, i, todas) => v.length >= 4 && todas.indexOf(v) === i);
}

// El código de barras es lo único que garantiza que dos productos son el mismo.
// Se descartan los códigos internos cortos que usan algunos sitios para combos,
// y los que tienen letras (como "TH-05S"), que no son códigos de barras.
// También se descartan los que empiezan con 2: son códigos que cada comercio
// inventa para uso propio, y dos tiendas pueden usar el mismo para cosas distintas.
function claveEan(ean) {
  const texto = String(ean || '').trim();
  if (!/^\d+$/.test(texto)) return null;
  const digitos = texto.replace(/^0+/, '');
  if (digitos.length < 12 || digitos.length > 14) return null;
  if (digitos.length === 13 && digitos.startsWith('2')) return null;
  return digitos;
}

// Precio por unidad que realmente se paga: si llevando 2 (o más) cada unidad sale
// más barata, se usa ese precio para decidir cuál es la oferta más barata.
function precioEfectivo(oferta) {
  const promo = oferta.promoCantidad;
  return promo && promo.precioUnidad > 0 && promo.precioUnidad < oferta.precio ? promo.precioUnidad : oferta.precio;
}

// ---------- El mismo producto en varias tiendas, sin código de barras ----------
// La Anónima y otras tiendas no publican el código de barras, y cada una escribe el
// nombre a su manera: "Aceite De Girasol Cañuelas 1.5 L" y "Aceite de Girasol
// Cañuelas x 1,5 Lt." son el mismo producto. Se juntan solo si tienen exactamente
// las mismas palabras y la misma medida. Así "Ibu 400" no se junta con "Ibu 600",
// ni una leche común con una "0% lactosa".
const PALABRAS_DE_RELLENO = new Set([...PALABRAS_VACIAS, 'c', 'mg', 'mts', 'mt', 'unid', 'unidades', 'u', 'rollos', 'rollo', 'pack', 'paq', 'm2']);
function firmaDelNombre(nombre) {
  const texto = normalizarMedidas(normalizar(nombre))
    // Medidas y cantidades ya las compara medidaTotal(): acá se sacan del nombre.
    .replace(/\d+(?:\.\d+)?(?:l|kg)(?![a-z0-9])/g, ' ')
    .replace(/\b\d+\s*(?:mts?|metros?|m|cm|mm|un|u|unid(?:ades)?|rollos?|panos?|panal(?:es)?|comp|caps|capsulas?|comprimidos?|toallitas?|saquitos?)\b/g, ' ')
    .replace(/\bx\s*\d+\b|\b\d+\s*x\b/g, ' ')
    .replace(/\(.*?unidades\)/g, ' ');
  const palabras = texto.split(/[^a-z0-9ñ]+/).filter((p) => p && !PALABRAS_DE_RELLENO.has(p));
  return [...new Set(palabras)].sort().join(' ');
}

function mismaMedida(a, b) {
  if (!a || !b) return !a && !b;
  return a.unidad === b.unidad && a.hojas === b.hojas && Math.abs(a.total - b.total) < 1e-6;
}

function juntarMismoProducto(lista) {
  const resultado = [];
  for (const grupo of lista) {
    const firma = firmaDelNombre(grupo.nombre);
    const medida = medidaTotal(grupo.nombre);
    // Sin medida, se exige un código de modelo (con números) para no juntar cosas genéricas.
    const seguro = medida || (firma.split(' ').length >= 3 && /\d/.test(firma));
    const igual = seguro && resultado.find((otro) => otro.firma === firma && mismaMedida(otro.medidaNombre, medida)
      && !otro.ofertas.some((o) => grupo.ofertas.some((p) => p.sitio === o.sitio)));
    if (igual) {
      igual.ofertas.push(...grupo.ofertas);
      igual.ean = igual.ean || grupo.ean;
      igual.imagen = igual.imagen || grupo.imagen;
      igual.orden = Math.min(igual.orden, grupo.orden);
    } else {
      resultado.push(Object.assign(grupo, { firma, medidaNombre: medida }));
    }
  }
  return resultado.map(({ firma, medidaNombre, ...grupo }) => grupo);
}

function agrupar(productos, { sinRendimiento = false } = {}) {
  const grupos = new Map();
  // Un producto con talles tiene un código por talle: si dos tiendas comparten
  // cualquiera de esos códigos, es el mismo producto.
  const grupoDeCodigo = new Map();
  productos.forEach((producto, orden) => {
    const codigos = [...new Set([producto.ean, ...(producto.eans || [])].map(claveEan).filter(Boolean))];
    const existente = codigos.map((c) => grupoDeCodigo.get(c)).find(Boolean);
    const ean = claveEan(producto.ean) || codigos[0] || null;
    const clave = existente || ean || `${producto.sitio}:${producto.url}`;
    for (const codigo of codigos) if (!grupoDeCodigo.has(codigo)) grupoDeCodigo.set(codigo, clave);
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        ean,
        nombre: producto.nombre,
        marca: producto.marca,
        imagen: producto.imagen,
        orden,
        ofertas: [],
      });
    }
    const grupo = grupos.get(clave);
    if (!grupo.imagen) grupo.imagen = producto.imagen;
    // Si un sitio repite el mismo código, se conserva su precio más bajo.
    const previa = grupo.ofertas.findIndex((oferta) => oferta.sitio === producto.sitio);
    if (previa === -1) grupo.ofertas.push(producto);
    else if (precioEfectivo(producto) < precioEfectivo(grupo.ofertas[previa])) grupo.ofertas[previa] = producto;
  });

  const lista = juntarMismoProducto([...grupos.values()]);
  for (const grupo of lista) {
    grupo.ofertas.sort((a, b) => Number(b.stock) - Number(a.stock) || precioEfectivo(a) - precioEfectivo(b));
    grupo.relevancia = Math.max(0, ...grupo.ofertas.map((o) => o.relevancia || 0));
    grupo.precioMinimo = precioEfectivo(grupo.ofertas[0]);
    const medida = medidaTotal(grupo.nombre);
    if (medida) {
      grupo.medida = medida;
      grupo.precioPorMedida = Math.round((grupo.precioMinimo / (medida.total * medida.hojas)) * 100) / 100;
    }
    grupo.ofertas = grupo.ofertas.map(({ ean, eans, imagen, marca, palabrasClave, relevancia, ...oferta }) => ({
      ...oferta,
      precioFinal: precioEfectivo(oferta),
    }));
  }
  // Primero lo que coincide con todas las palabras buscadas, y dentro de eso, del
  // precio más barato al más caro (contando las promos por cantidad).
  // Si la mayoría de los productos dice cuánto trae (litros, kilos o metros), se
  // ordena por lo que rinde: precio por litro, kilo o metro. Los que no lo dicen van después.
  // Cápsulas y comprimidos se comparan entre sí: los dos son "una toma".
  const familia = (u) => (u === 'cápsula' || u === 'comprimido' ? 'toma' : u);
  const conMedida = lista.filter((g) => g.medida);
  const cuenta = {};
  for (const g of conMedida) cuenta[familia(g.medida.unidad)] = (cuenta[familia(g.medida.unidad)] || 0) + 1;
  const [unidadComun, cuantos] = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0] || [];
  const porRendimiento = !sinRendimiento && unidadComun && cuantos >= 2 && cuantos * 2 >= lista.length;
  // Medicamentos de varias dosis: primero la dosis más común, cada una ordenada por
  // precio por toma. Así un 400 mg no compite con un 600 mg.
  const lugarDosis = new Map();
  if (porRendimiento && unidadComun === 'toma') {
    const cuentaDosis = new Map();
    for (const g of lista) { g.dosis = dosisDe(g.nombre); if (g.dosis) cuentaDosis.set(g.dosis, (cuentaDosis.get(g.dosis) || 0) + 1); }
    [...cuentaDosis].sort((a, b) => b[1] - a[1] || a[0] - b[0]).forEach(([d], i) => lugarDosis.set(d, i));
  }
  const dosisDelGrupo = (g) => (lugarDosis.has(g.dosis) ? lugarDosis.get(g.dosis) : lugarDosis.size);
  const clave = (g) => (porRendimiento ? (g.medida && familia(g.medida.unidad) === unidadComun ? [0, dosisDelGrupo(g), g.precioPorMedida] : [1, 0, g.precioMinimo]) : [0, 0, g.precioMinimo]);
  lista.sort((a, b) => {
    const [ga, da, pa] = clave(a);
    const [gb, db, pb] = clave(b);
    return b.relevancia - a.relevancia || ga - gb || da - db || pa - pb || a.orden - b.orden;
  });
  return lista.map(({ orden, relevancia, dosis, ...grupo }) => grupo);
}

// Le pregunta a todas las tiendas a la vez. "filtrar" decide qué productos se quedan.
// Los buscadores de las tiendas a veces entienden peor una medida ("leche 1 litro")
// que la palabra sola ("leche"). Con una medida en la búsqueda se pregunta de las dos
// formas, se juntan los resultados y la app filtra por la medida.
function consultasParaTiendas(consulta) {
  const sinMedidas = consulta
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:mililitros?|ml|cc|litros?|lts?|l|gramos?|grs?|gr|g|kilos?|kgs?|kg)\b\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const consultas = [consulta];
  if (sinMedidas && sinMedidas.length >= 3 && sinMedidas !== consulta.trim()) consultas.push(sinMedidas);
  // "pañales niños" o "zapatillas calzado": la palabra elegida en la pregunta la usa
  // la app para filtrar, pero en el buscador de la tienda achica demasiado los
  // resultados. Se busca también sin ella.
  const palabras = consulta.trim().split(/\s+/);
  const normalizadas = palabras.map((p) => normalizar(p));
  const sinSentido = palabras.filter((p, i) => !sentidoDe(normalizadas[i], normalizadas)).join(' ');
  if (sinSentido.length >= 3 && sinSentido !== consulta.trim() && !consultas.includes(sinSentido)) consultas.push(sinSentido);
  return consultas;
}

async function buscarEnSitio(sitio, consulta) {
  const consultas = consultasParaTiendas(consulta);
  if (consultas.length === 1) return sitio.buscar(consulta);
  const resultados = await Promise.allSettled(consultas.map((c) => sitio.buscar(c)));
  if (resultados.every((r) => r.status === 'rejected')) throw resultados[0].reason;
  const vistos = new Set();
  return resultados.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter((p) => {
    const clave = p.url || `${p.nombre}|${p.precio}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

async function consultarSitios(consulta, sitios, filtrar) {
  const estados = [];
  const porSitio = await Promise.all(
    sitios.map(async (sitio) => {
      const inicio = Date.now();
      try {
        // Los productos sin stock no se muestran: no se pueden comprar.
        const encontrados = (await buscarEnSitio(sitio, consulta)).filter((producto) => producto.precio > 0 && producto.stock !== false && filtrar(producto));
        estados.push({ id: sitio.id, nombre: sitio.nombre, rubro: sitio.rubro, aviso: sitio.aviso, reputacion: sitio.reputacion || sitio.nombre, ok: true, cantidad: encontrados.length, ms: Date.now() - inicio });
        return encontrados;
      } catch (error) {
        const motivo = error.name === 'TimeoutError' ? 'El sitio tardó demasiado en responder' : error.message;
        estados.push({ id: sitio.id, nombre: sitio.nombre, rubro: sitio.rubro, aviso: sitio.aviso, reputacion: sitio.reputacion || sitio.nombre, ok: false, cantidad: 0, error: motivo, ms: Date.now() - inicio });
        return [];
      }
    })
  );
  estados.sort((a, b) => sitios.findIndex((s) => s.id === a.id) - sitios.findIndex((s) => s.id === b.id));

  // Se intercalan los resultados para respetar el orden de relevancia de cada sitio.
  const intercalados = [];
  const maximo = Math.max(0, ...porSitio.map((lista) => lista.length));
  for (let i = 0; i < maximo; i++) {
    for (const lista of porSitio) if (lista[i]) intercalados.push(lista[i]);
  }
  return { estados, productos: intercalados };
}

// minimo 1 acepta coincidencias parciales; minimo 2 exige todas las palabras.

// ---------- Preguntas para afinar la búsqueda ----------
// Como un vendedor de mostrador: si el pedido es amplio ("leche", "remera"), se
// sugieren preguntas con opciones sacadas de los productos encontrados.

// Palabras frecuentes que no ayudan a elegir.
const PALABRAS_GENERICAS = new Set([
  'pack', 'unidad', 'unidades', 'sabor', 'envase', 'botella', 'caja', 'bolsa', 'precio', 'oferta',
  'promo', 'nuevo', 'nueva', 'original', 'originals', 'clasico', 'clasica', 'talle', 'color', 'colores',
  'negro', 'negra', 'blanco', 'blanca', 'azul', 'rojo', 'gris', 'verde', 'rosa', 'marron', 'beige',
  'combo', 'kit', 'set', 'regalo', 'surtido', 'variedad', 'modelo', 'linea', 'version', 'edicion',
]);

// ---------- Talles de pañales ----------
// Los pañales no informan el talle aparte: está en el nombre ("Huggies Classic M x 64",
// "Pampers Premium Care Gde 44u", "Recién Nacido"). El precio por pañal solo sirve
// entre pañales del mismo talle: los chicos traen más unidades por el mismo precio.
const TALLES_PANAL = [
  ['RN+', /\brn\s*\+/], ['RN', /\brn\b|recien nacido/], ['XXXG', /\b(?:xxxg|xxxl)\b/], ['XXG', /\b(?:xxg|xxl)\b/],
  ['XG', /\b(?:xg|xgd|xl|extra grande)\b/], ['G', /\b(?:g|gde|grande|l)\b/], ['M', /\b(?:m|med|mediano|medium)\b/],
  ['P', /\b(?:p|peq|pequeno|chico|s)\b/],
];
const esBusquedaDePanales = (palabras) => palabras.some((p) => /^panal(?:es)?$/.test(p));
function talleDePanal(nombre) {
  const t = normalizar(nombre);
  const encontrado = TALLES_PANAL.find(([, patron]) => patron.test(t));
  return encontrado ? encontrado[0] : null;
}

const ORDEN_TALLES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '2XL', '3XL'];

function textoDeMedida(medida) {
  const m = medida.match(/^(\d+(?:\.\d+)?)(l|kg)$/);
  const valor = Number(m[1]);
  if (m[2] === 'l') return valor < 1 ? `${Math.round(valor * 1000)} ml` : `${valor} l`;
  return valor < 1 ? `${Math.round(valor * 1000)} g` : `${valor} kg`;
}

function masFrecuentes(conteo, minimo, cantidad) {
  return [...conteo.entries()].filter(([, n]) => n >= minimo).sort((a, b) => b[1] - a[1]).slice(0, cantidad).map(([valor]) => valor);
}

function capitalizar(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function sugerirPreguntas(palabras, productos, talle) {
  if (productos.length < 8) return [];
  const yaPedido = (palabra) => palabras.some((p) => p === palabra || variantes(p).includes(palabra) || (SINONIMOS.get(p) || []).includes(palabra));
  const textos = productos.map((p) => normalizarMedidas(normalizar(`${p.nombre}`)));
  const preguntas = [];

  // ¿Calzado o eléctrica? ¿Pañal de bebé o de adulto? Va primero: sin esto, el resto de las preguntas mezcla todo.
  for (const sentido of SENTIDOS) {
    if (!palabras.some((p) => sentido.palabra.test(p))) continue;
    if (palabras.some((p) => sentidoDe(p, palabras))) continue;
    const completos = productos.map((p) => normalizar(p.nombre));
    const presentes = sentido.opciones.filter((o) => completos.some((t) => o.pistas.test(t)));
    if (presentes.length >= 2) preguntas.push({ pregunta: sentido.pregunta, opciones: presentes.map((o) => ({ texto: o.texto, agregar: o.clave })) });
  }

  // Pañales: después, el talle, antes de comparar el precio por pañal.
  if (!talle && esBusquedaDePanales(palabras)) {
    const conteo = new Map();
    for (const p of productos) { const t = talleDePanal(p.nombre); if (t) conteo.set(t, (conteo.get(t) || 0) + 1); }
    const opciones = ['RN', 'RN+', 'P', 'M', 'G', 'XG', 'XXG', 'XXXG'].filter((t) => conteo.get(t) >= 2);
    if (opciones.length >= 2) preguntas.push({ pregunta: '¿Qué talle de pañal?', opciones: opciones.map((t) => ({ texto: t, agregar: `talle ${t}` })) });
  }

  // Medicamentos: ¿qué dosis? Solo si la búsqueda todavía no dice un número.
  if (!palabras.some(esNumero) && !palabras.some((p) => /^\d+mg$/.test(p))) {
    const conteo = new Map();
    for (const p of productos) {
      const medida = medidaTotal(p.nombre);
      if (!medida || !['cápsula', 'comprimido'].includes(medida.unidad)) continue;
      const d = dosisDe(p.nombre);
      if (d) conteo.set(d, (conteo.get(d) || 0) + 1);
    }
    const opciones = [...conteo].filter(([, n]) => n >= 2).map(([d]) => d).sort((a, b) => a - b).slice(0, 6);
    if (opciones.length >= 2) preguntas.push({ pregunta: '¿Qué dosis?', opciones: opciones.map((d) => ({ texto: `${d} mg`, agregar: String(d) })) });
  }

  // ¿Qué presentación? (1 l, 500 ml, 1 kg...)
  if (!palabras.some(esMedida)) {
    const conteo = new Map();
    for (const t of textos) for (const m of new Set(t.match(/(?<![\d.])\d+(?:\.\d+)?(?:l|kg)(?![a-z0-9])/g) || [])) conteo.set(m, (conteo.get(m) || 0) + 1);
    const opciones = masFrecuentes(conteo, 2, 6);
    if (opciones.length >= 2) preguntas.push({ pregunta: '¿Qué presentación?', opciones: opciones.map((m) => ({ texto: textoDeMedida(m), agregar: textoDeMedida(m) })) });
  }

  // ¿Qué talle?
  if (!talle && !esBusquedaDePanales(palabras)) {
    const conteo = new Map();
    for (const p of productos) for (const t of p.talles || []) conteo.set(t, (conteo.get(t) || 0) + 1);
    const opciones = masFrecuentes(conteo, 3, 10).sort((a, b) => {
      const ia = ORDEN_TALLES.indexOf(a); const ib = ORDEN_TALLES.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0 || ib >= 0) return ia >= 0 ? -1 : 1;
      return Number(a) - Number(b) || a.localeCompare(b);
    });
    if (opciones.length >= 2) preguntas.push({ pregunta: '¿Qué talle?', opciones: opciones.slice(0, 8).map((t) => ({ texto: t, agregar: `talle ${t}` })) });
  }

  // ¿Para quién?
  const publicos = [['dama', 'Mujer', 'mujer'], ['hombre', 'Hombre', 'hombre'], ['nino', 'Niños', 'niños']];
  if (!esBusquedaDePanales(palabras) && !publicos.some(([clave]) => yaPedido(clave) || palabras.some((p) => (SINONIMOS.get(p) || []).includes(clave)))) {
    const presentes = publicos.filter(([clave]) => {
      const textosCompletos = productos.map((p) => normalizar(`${p.nombre} ${p.palabrasClave || ''}`));
      return textosCompletos.filter((t) => coincidePalabra(t, clave)).length >= 2;
    });
    if (presentes.length >= 2) preguntas.push({ pregunta: '¿Para quién es?', opciones: presentes.map(([, texto, agregar]) => ({ texto, agregar })) });
  }

  // ¿Qué tipo? Palabras que aparecen en varios productos pero no en todos.
  const marcas = new Set(productos.map((p) => normalizar(p.marca || '').trim()).filter(Boolean));
  const palabrasDeMarcas = new Set([...marcas].flatMap((m) => m.split(/\s+/)));
  // Las palabras de "¿Para quién?" (mujer, hombre...) no se repiten como tipo.
  const dePublico = new Set(['dama', 'hombre', 'nino'].flatMap((c) => SINONIMOS.get(c) || [c]));
  const sirve = (w) => w.length >= 4 && !PALABRAS_VACIAS.has(w) && !PALABRAS_GENERICAS.has(w) && !palabrasDeMarcas.has(w) && !dePublico.has(w) && !yaPedido(w);
  const conteoTipos = new Map();
  const conteoPares = new Map();
  for (const t of textos) {
    const lista = t.split(/[^a-zñ]+/).filter(Boolean);
    for (const w of new Set(lista.filter(sirve))) conteoTipos.set(w, (conteoTipos.get(w) || 0) + 1);
    const pares = new Set();
    for (let i = 0; i + 1 < lista.length; i++) if (sirve(lista[i]) && sirve(lista[i + 1])) pares.add(`${lista[i]} ${lista[i + 1]}`);
    for (const par of pares) conteoPares.set(par, (conteoPares.get(par) || 0) + 1);
  }
  // "larga" y "vida" casi siempre van juntas: se ofrece "larga vida" como una sola opción.
  for (const [par, n] of conteoPares) {
    const [a, b] = par.split(' ');
    if (n >= 3 && n >= 0.8 * Math.max(conteoTipos.get(a) || 0, conteoTipos.get(b) || 0)) {
      conteoTipos.set(par, n);
      conteoTipos.delete(a);
      conteoTipos.delete(b);
    }
  }
  // "proteina" y "protein" son la misma opción: queda la más frecuente.
  const tipos = masFrecuentes(new Map([...conteoTipos].filter(([, n]) => n <= productos.length * 0.8)), 3, 10)
    .filter((w, i, todas) => !todas.slice(0, i).some((x) => x.startsWith(w) || w.startsWith(x)))
    .slice(0, 6);
  if (tipos.length >= 2) preguntas.push({ pregunta: '¿De qué tipo?', opciones: tipos.map((w) => ({ texto: capitalizar(w), agregar: w })) });

  // ¿Alguna marca?
  const conteoMarcas = new Map();
  for (const p of productos) {
    const marca = (p.marca || '').trim();
    if (marca && !palabras.some((w) => normalizar(marca).includes(w))) conteoMarcas.set(marca, (conteoMarcas.get(marca) || 0) + 1);
  }
  // Se unifican mayúsculas: "PLAYADITO" y "Playadito" son la misma marca.
  const porNombre = new Map();
  for (const [marca, n] of conteoMarcas) {
    const clave = normalizar(marca);
    const previa = porNombre.get(clave);
    porNombre.set(clave, previa ? [previa[0], previa[1] + n] : [marca, n]);
  }
  const marcasFrecuentes = [...porNombre.values()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (marcasFrecuentes.length >= 2) preguntas.push({ pregunta: '¿Alguna marca en especial?', opciones: marcasFrecuentes.map(([m]) => ({ texto: capitalizar(m.toLowerCase()), agregar: m.toLowerCase() })) });

  return preguntas.slice(0, 3);
}

async function compararPorTexto(consultaOriginal, sitios, minimo = 1) {
  const { sinTalle, talle } = separarTalle(consultaOriginal);
  const consulta = sinTalle || consultaOriginal;
  const palabras = normalizarMedidas(normalizar(consulta)).split(/\s+/).filter(Boolean);
  const { estados, productos } = await consultarSitios(consulta, sitios, (producto) => {
    // Con talle pedido, solo cuentan los productos que tienen ese talle con stock.
    // Las tiendas que no informan talles quedan afuera: no se puede asegurar que lo tengan.
    if (talle && esBusquedaDePanales(palabras)) {
      if (talleDePanal(producto.nombre) !== talle) return false;
    } else if (talle && !(producto.talles && producto.talles.includes(talle))) return false;
    producto.relevancia = relevancia(producto, palabras);
    return producto.relevancia >= minimo;
  });
  // Las coincidencias completas van antes que las parciales.
  productos.sort((a, b) => b.relevancia - a.relevancia);
  // Si hay productos con todo lo que se pidió, se muestran solo esos. Las
  // coincidencias parciales aparecen únicamente cuando no hay ninguna completa.
  const completas = productos.filter((p) => p.relevancia >= 2).length;
  const parciales = completas === 0 && productos.length > 0;
  if (completas > 0) productos.splice(completas);
  // Cada tienda muestra cuántos productos quedaron de verdad después de filtrar.
  for (const estado of estados) {
    if (estado.ok) estado.cantidad = productos.filter((p) => p.sitio === estado.id).length;
  }
  const preguntas = sugerirPreguntas(palabras, productos, talle);
  // Pañales de varios talles mezclados: el precio por pañal engaña, se ordena por precio
  // hasta que se elige el talle.
  const tallesMezclados = !talle && esBusquedaDePanales(palabras) && new Set(productos.map((p) => talleDePanal(p.nombre)).filter(Boolean)).size > 1;
  return { consulta: consultaOriginal, talle, parciales, preguntas, sitios: estados, grupos: agrupar(productos, { sinRendimiento: tallesMezclados }) };
}

// Un nombre de producto largo ("Yerba Mate Suave Playadito 500 Gr") se achica a
// sus palabras útiles para buscarlo en las tiendas que no publican el código.
function nombreParaBuscar(nombre) {
  return normalizar(nombre)
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .split(/\s+/)
    .filter((palabra) => palabra.length > 2 && !/^\d+$/.test(palabra))
    .slice(0, 4)
    .join(' ');
}

// Búsqueda por código de barras (lo que devuelve el escáner del celular).
// Primero se busca el código exacto; con el nombre encontrado se buscan también
// las tiendas que no publican el código, y el producto exacto queda primero.
async function compararPorCodigo(codigo, sitios) {
  const ean = claveEan(codigo);
  const exacto = await consultarSitios(codigo, sitios, (producto) => claveEan(producto.ean) === ean);
  const nombre = exacto.productos[0] && exacto.productos[0].nombre;
  if (!nombre) {
    return { consulta: codigo, codigo: ean, sitios: exacto.estados, grupos: [] };
  }
  const porNombre = await compararPorTexto(nombreParaBuscar(nombre), sitios, 2);
  const productos = [...exacto.productos, ...porNombre.grupos.flatMap((grupo) => grupo.ofertas.map((oferta) => ({ ...oferta, ean: grupo.ean || '', imagen: grupo.imagen, marca: grupo.marca })))];
  const grupos = agrupar(productos);
  grupos.sort((a, b) => Number(b.ean === ean) - Number(a.ean === ean));
  // Cada tienda cuenta lo que aportó en cualquiera de las dos búsquedas.
  const estados = exacto.estados.map((estado) => {
    const otro = porNombre.sitios.find((s) => s.id === estado.id);
    const cantidad = grupos.filter((g) => g.ofertas.some((o) => o.sitio === estado.id)).length;
    return { ...estado, ok: estado.ok || (otro && otro.ok), cantidad };
  });
  return { consulta: codigo, codigo: ean, nombre, sitios: estados, grupos };
}

function esCodigo(consulta) {
  return /^\d{8,14}$/.test(consulta.trim()) && claveEan(consulta) !== null;
}

async function comparar(consulta, sitios = SITIOS) {
  const limpia = String(consulta).trim();
  return esCodigo(limpia) ? compararPorCodigo(limpia, sitios) : compararPorTexto(limpia, sitios);
}

module.exports = { sugerirPreguntas, consultasParaTiendas, comparar, agrupar, normalizar, claveEan, esCodigo, medidaTotal, firmaDelNombre, talleDePanal, dosisDe };
