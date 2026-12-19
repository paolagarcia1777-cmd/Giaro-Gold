// Extrae las JOYAS POR ENCARGO del mayorista (tienda WooCommerce, precios públicos).
// Uso: npm run mayorista            → descarga solo imágenes nuevas
//      npm run mayorista -- --forzar → vuelve a descargar todas las imágenes
// Salida: data/fuente/mayorista.json (PRIVADO: incluye costo y URL de origen) y public/img/encargo/*.webp
//
// Usa la API pública de la tienda (/wp-json/wc/store/v1/products), la misma que alimenta
// las páginas de cada categoría y producto, así que no depende de JavaScript.
import fs from "node:fs";
import sharp from "sharp";
import { ruta, leerJSON, escribirJSON, slug, textoPlano, enParalelo } from "./util.mjs";

// La dirección de la tienda está en config/privado.json, que no se sube a GitHub.
const TIENDA = leerJSON(ruta("config", "privado.json"), {}).tienda_mayorista;
if (!TIENDA) { console.error("✖ Falta config/privado.json con \"tienda_mayorista\" (la dirección de la tienda del mayorista)."); process.exit(1); }
const API = `${TIENDA}/wp-json/wc/store/v1/products`;
const DIR_IMG = ruta("public", "img", "encargo");
const MAX_IMAGENES = 5;
const FORZAR = process.argv.includes("--forzar");
const AGENTE = { "User-Agent": "Mozilla/5.0 (catalogo-giaro-gold; actualizacion de precios)" };

// slug de categoría en la tienda → nombre que se muestra en el sitio
const CATEGORIAS = {
  "aretes": "Aretes",
  "balineria": "Balinería",
  "cadenas-caballero": "Cadenas Caballero",
  "cadenas-dama": "Cadenas Dama",
  "candongas": "Candongas",
  "conjuntos": "Conjuntos",
  "cruceros": "Cruceros",
  "dijes": "Dijes",
  "exclusividad": "Exclusividad",
  "herrajes": "Herrajes",
  "pulseras": "Pulseras",
  "pulseras-en-balineria": "Pulseras en balinería",
  "rosarios": "Rosarios",
  "tobilleras": "Tobilleras",
};

async function pedir(url, intentos = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: AGENTE });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r;
    } catch (e) {
      if (i >= intentos) throw new Error(`${url}: ${e.message}`);
      await new Promise((res) => setTimeout(res, 1500 * i));
    }
  }
}

async function todosLosProductos() {
  const lista = [];
  for (let pagina = 1; ; pagina++) {
    const r = await pedir(`${API}?per_page=100&page=${pagina}&orderby=id&order=asc`);
    const total = Number(r.headers.get("x-wp-total"));
    const paginas = Number(r.headers.get("x-wp-totalpages"));
    lista.push(...(await r.json()));
    console.log(`API página ${pagina}/${paginas} · ${lista.length}/${total} productos`);
    if (pagina >= paginas) break;
  }
  return lista;
}

async function guardarImagen(url, destino, conMiniatura) {
  const grande = `${DIR_IMG}/${destino}.webp`;
  const mini = `${DIR_IMG}/${destino}-480.webp`;
  if (!FORZAR && fs.existsSync(grande) && (!conMiniatura || fs.existsSync(mini))) return true;
  try {
    const buf = Buffer.from(await (await pedir(url)).arrayBuffer());
    await sharp(buf).rotate().resize({ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toFile(grande);
    if (conMiniatura) await sharp(buf).rotate().resize({ width: 480, height: 480, fit: "inside" }).webp({ quality: 75 }).toFile(mini);
    return true;
  } catch (e) {
    console.warn(`  ⚠ imagen no descargada: ${url} (${e.message})`);
    return false;
  }
}

fs.mkdirSync(DIR_IMG, { recursive: true });
const crudos = await todosLosProductos();
const avisos = [];
const sinCategoria = new Set();

const productos = await enParalelo(crudos, 4, async (p) => {
  const ref = (p.sku || String(p.id)).trim();
  const cats = (p.categories || []).map((c) => c.slug);
  const catSlug = cats.find((s) => CATEGORIAS[s]);
  if (!catSlug) cats.forEach((s) => sinCategoria.add(s));
  const categoria = catSlug ? CATEGORIAS[catSlug] : (p.categories?.[0]?.name || "Otros");

  const unidades = 10 ** (p.prices?.currency_minor_unit ?? 0);
  const precio = p.prices?.price ? Number(p.prices.price) / unidades : null;
  if (!precio) avisos.push(`Sin precio: ${p.name} (Ref. ${ref}) ${p.permalink}`);

  const imagenes = [];
  let miniatura = null;
  const fotos = (p.images || []).slice(0, MAX_IMAGENES);
  for (let k = 0; k < fotos.length; k++) {
    const nombreArchivo = `${slug(ref)}-${slug(p.name).slice(0, 50)}-${k + 1}`;
    if (await guardarImagen(fotos[k].src, nombreArchivo, k === 0)) {
      imagenes.push(`img/encargo/${nombreArchivo}.webp`);
      if (k === 0) miniatura = `img/encargo/${nombreArchivo}-480.webp`;
    }
  }
  if (!imagenes.length) avisos.push(`Sin imágenes: ${p.name} (Ref. ${ref})`);

  return {
    id: `EN-${slug(ref)}`,
    tipo: "encargo",
    nombre: textoPlano(p.name),
    referencia: ref,
    categoria,
    categorias_origen: cats,
    descripcion: textoPlano(p.short_description || p.description || ""),
    imagenes,
    miniatura,
    precio_base: precio, // costo del mayorista (PRIVADO)
    disponible: Boolean(p.is_in_stock && p.is_purchasable && precio),
    stock_origen: textoPlano(p.stock_availability?.text || ""),
    url_origen: p.permalink, // PRIVADO
  };
});

// Conteo por categoría para comparar con la tienda
const porCategoria = {};
for (const p of productos) porCategoria[p.categoria] = (porCategoria[p.categoria] || 0) + 1;

escribirJSON(ruta("data", "fuente", "mayorista.json"), {
  fuente: `${TIENDA}/tienda/`,
  extraido: new Date().toISOString(),
  total: productos.length,
  por_categoria: porCategoria,
  productos,
});

console.log(`\n✔ ${productos.length} productos del mayorista`);
console.table(porCategoria);
if (sinCategoria.size) console.log("Categorías de la tienda no mapeadas:", [...sinCategoria].join(", "));
if (avisos.length) console.log("\nRevisar:\n- " + avisos.join("\n- "));
