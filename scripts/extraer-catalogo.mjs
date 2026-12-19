// Extrae los TEJIDOS PROPIOS del catálogo de Canva (PDF).
// Uso: npm run catalogo [-- ruta/al/catalogo.pdf]
// Salida: data/fuente/tejidos.json, public/img/tejidos/*.webp y public/img/arma-tu-pulsera/*.webp
//
// Cómo funciona: en cada página busca los textos de precio ($xx.xxx), les asigna el nombre que
// está justo encima y la foto de la página (si hay 2 fotos y 2 precios, se emparejan de arriba a abajo).
// Las fotos se recortan renderizando la página, así salen exactamente como se ven en el catálogo.
import fs from "node:fs";
import * as mupdf from "mupdf";
import sharp from "sharp";
import { ruta, escribirJSON, slug } from "./util.mjs";

const PDF = process.argv[2] || ruta("fuentes", "catalogo-giaro-gold.pdf");
const ESCALA = 3; // 1 punto PDF → 3 px (fotos de ~1000 px)
const DIR_IMG = ruta("public", "img", "tejidos");
const DIR_ARMA = ruta("public", "img", "arma-tu-pulsera");

if (!fs.existsSync(PDF)) {
  console.error(`No encuentro el catálogo en: ${PDF}\nCópialo a fuentes/catalogo-giaro-gold.pdf o pasa la ruta: npm run catalogo -- "C:/ruta/catalogo.pdf"`);
  process.exit(1);
}
fs.rmSync(DIR_IMG, { recursive: true, force: true });
fs.rmSync(DIR_ARMA, { recursive: true, force: true });
fs.mkdirSync(DIR_IMG, { recursive: true });
fs.mkdirSync(DIR_ARMA, { recursive: true });

const doc = mupdf.Document.openDocument(fs.readFileSync(PDF), "application/pdf");
const RE_PRECIO = /^\$\s*[\d.]+$/;
const IGNORAR = /joyas\.giarogold|^cat[aá]logo$/i;

const centroX = (b) => b.x + b.w / 2;
const contiene = (a, b, tol = 3) =>
  b.x >= a.x - tol && b.y >= a.y - tol && b.x + b.w <= a.x + a.w + tol && b.y + b.h <= a.y + a.h + tol;

function limpiarNombre(t) {
  const s = t.replace(/\s+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function categoriaDe(nombre) {
  const n = nombre.toLowerCase();
  if (n.startsWith("anillo")) return "Anillos";
  if (n.startsWith("set") || n.includes("pareja")) return "Sets";
  if (n.startsWith("pulsera")) return "Pulseras";
  return "Otros";
}

/** Fotos "reales" de la página: imágenes grandes, quitando marcos que contienen otra foto. */
function fotosDePagina(bloques) {
  const grandes = bloques.filter((b) => b.type === "image" && b.bbox.w > 250 && b.bbox.h > 250).map((b) => b.bbox);
  // Si un marco contiene otra imagen, nos quedamos con la de adentro.
  let fotos = grandes.filter((a) => !grandes.some((b) => b !== a && contiene(a, b) && b.w * b.h < a.w * a.h));
  // Imágenes casi iguales superpuestas (sombra + foto): dejar la última dibujada.
  fotos = fotos.filter((a, i) => !fotos.some((b, j) => j > i && Math.abs(a.w - b.w) < 4 && Math.abs(a.h - b.h) < 4 && Math.abs(a.x - b.x) < 30 && Math.abs(a.y - b.y) < 30));
  return fotos.sort((a, b) => a.y - b.y || a.x - b.x);
}

async function recortar(pngPagina, bbox, destino) {
  const meta = await sharp(pngPagina).metadata();
  const left = Math.max(0, Math.round(bbox.x * ESCALA));
  const top = Math.max(0, Math.round(bbox.y * ESCALA));
  const width = Math.min(meta.width - left, Math.round(bbox.w * ESCALA));
  const height = Math.min(meta.height - top, Math.round(bbox.h * ESCALA));
  const base = sharp(pngPagina).extract({ left, top, width, height });
  await base.clone().resize({ width: 1000, height: 1000, fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toFile(destino + ".webp");
  await base.clone().resize({ width: 480, height: 480, fit: "inside" }).webp({ quality: 75 }).toFile(destino + "-480.webp");
}

const productos = [];
const avisos = [];
const paginasArma = [];
let contador = 0;

for (let i = 0; i < doc.countPages(); i++) {
  const numPagina = i + 1;
  const page = doc.loadPage(i);
  const j = JSON.parse(page.toStructuredText("preserve-images").asJSON());
  const lineas = j.blocks.filter((b) => b.type === "text").flatMap((b) => b.lines)
    .map((l) => ({ texto: l.text.trim(), bbox: l.bbox })).filter((l) => l.texto && !IGNORAR.test(l.texto));
  const precios = lineas.filter((l) => RE_PRECIO.test(l.texto.replace(/\s/g, "")));
  const textos = lineas.filter((l) => !RE_PRECIO.test(l.texto.replace(/\s/g, "")));
  const fotos = fotosDePagina(j.blocks);
  const todo = lineas.map((l) => l.texto).join(" ");

  const esProducto = precios.length >= 1 && precios.length <= 3 && fotos.length >= 1 && fotos.length <= 2;
  if (!esProducto) {
    if (/disponibles|talla/i.test(todo)) paginasArma.push(numPagina);
    continue;
  }

  // Cada línea de texto se asigna al precio más cercano que está debajo de ella.
  const grupos = precios.map((p) => ({ precio: p, nombre: [] }));
  for (const t of textos) {
    let mejor = null, mejorPuntaje = Infinity;
    for (const g of grupos) {
      const dy = g.precio.bbox.y - t.bbox.y;
      if (dy < -5 || dy > 230) continue;
      const puntaje = dy + Math.abs(centroX(g.precio.bbox) - centroX(t.bbox));
      if (puntaje < mejorPuntaje) { mejor = g; mejorPuntaje = puntaje; }
    }
    if (mejor) mejor.nombre.push(t);
    else avisos.push(`Pág. ${numPagina}: texto sin precio asociado: "${t.texto}"`);
  }
  grupos.sort((a, b) => a.precio.bbox.y - b.precio.bbox.y || a.precio.bbox.x - b.precio.bbox.x);

  const pix = page.toPixmap(mupdf.Matrix.scale(ESCALA, ESCALA), mupdf.ColorSpace.DeviceRGB, false, true);
  const png = Buffer.from(pix.asPNG());

  // Emparejar foto ↔ producto
  const fotoDe = (k) => {
    if (fotos.length === 1) return 0;
    if (fotos.length === grupos.length) return k;
    const yc = grupos[k].precio.bbox.y;
    let m = 0;
    fotos.forEach((f, x) => { if (Math.abs(f.y + f.h / 2 - yc) < Math.abs(fotos[m].y + fotos[m].h / 2 - yc)) m = x; });
    avisos.push(`Pág. ${numPagina}: ${fotos.length} fotos para ${grupos.length} precios, revisar la foto de "${grupos[k].nombre.map((n) => n.texto).join(" ")}"`);
    return m;
  };

  const archivosFoto = new Map();
  for (let k = 0; k < grupos.length; k++) {
    const g = grupos[k];
    contador++;
    const id = `GG-${String(contador).padStart(3, "0")}`;
    const nombre = limpiarNombre(g.nombre.sort((a, b) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x).map((n) => n.texto).join(" "));
    const precio = Number(g.precio.texto.replace(/\D/g, ""));
    if (!nombre) avisos.push(`Pág. ${numPagina}: precio ${g.precio.texto} sin nombre`);

    const f = fotoDe(k);
    if (!archivosFoto.has(f)) {
      const archivo = `${id}-${slug(nombre || "joya")}`;
      await recortar(png, fotos[f], `${DIR_IMG}/${archivo}`);
      archivosFoto.set(f, archivo);
    }
    const archivo = archivosFoto.get(f);
    productos.push({
      id,
      tipo: "propio",
      nombre,
      referencia: id,
      categoria: categoriaDe(nombre),
      descripcion: "",
      imagenes: [`img/tejidos/${archivo}.webp`],
      miniatura: `img/tejidos/${archivo}-480.webp`,
      precio_base: precio,
      pagina_catalogo: numPagina,
      foto_compartida: grupos.length > fotos.length,
    });
  }
  console.log(`Pág. ${numPagina}: ${grupos.map((g) => `${g.nombre.map((n) => n.texto).join(" ").replace(/\s+/g, " ")} ${g.precio.texto}`).join(" | ")}`);
}

// Páginas informativas "Arma tu pulsera" (balines, herrajes, hilos, tallas) como imágenes completas
for (const n of paginasArma) {
  const pix = doc.loadPage(n - 1).toPixmap(mupdf.Matrix.scale(1.6, 1.6), mupdf.ColorSpace.DeviceRGB, false, true);
  await sharp(Buffer.from(pix.asPNG())).webp({ quality: 80 }).toFile(`${DIR_ARMA}/pagina-${n}.webp`);
}

// Avisos de posibles duplicados (mismo nombre y precio)
const vistos = new Map();
for (const p of productos) {
  const k = `${p.nombre.toLowerCase()}|${p.precio_base}`;
  if (vistos.has(k)) avisos.push(`Posible duplicado: ${vistos.get(k)} y ${p.id} ("${p.nombre}" ${p.precio_base})`);
  else vistos.set(k, p.id);
}

escribirJSON(ruta("data", "fuente", "tejidos.json"), {
  fuente: PDF.split(/[\\/]/).pop(),
  extraido: new Date().toISOString(),
  paginas_arma_tu_pulsera: paginasArma.map((n) => `img/arma-tu-pulsera/pagina-${n}.webp`),
  productos,
});
console.log(`\n✔ ${productos.length} tejidos extraídos · ${paginasArma.length} páginas "Arma tu pulsera"`);
if (avisos.length) console.log("\nRevisar:\n- " + avisos.join("\n- "));
