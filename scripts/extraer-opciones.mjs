// Saca del catálogo de Canva (PDF) la foto de cada hilo, balín, neopreno y herraje de "Arma tu pulsera".
// Uso: node scripts/extraer-opciones.mjs   (solo hace falta si cambian esas páginas del catálogo)
// Salida: public/img/opciones/<lista>-<grupo>-<opción>.webp, con fondo transparente.
//
// En el PDF cada foto viene suelta y ya recortada. MAPA dice qué foto es cada opción:
// [página, número de foto en esa página]. Los nombres son los de data/ajustes.json → arma_tu_pulsera.listas.
import fs from "node:fs";
import * as mupdf from "mupdf";
import sharp from "sharp";
import { ruta, slug } from "./util.mjs";

const PDF = ruta("fuentes", "catalogo-giaro-gold.pdf");
const DIR = ruta("public", "img", "opciones");
const NADA = { r: 0, g: 0, b: 0, alpha: 0 };

const MAPA = {
  Hilo: {
    "Chino 0.8 mm": { Negro: [61, 5], Rojo: [61, 6], "Beige oscuro": [61, 7], "Azul rey eléctrico": [61, 8], Rosado: [61, 9], Lila: [61, 10] },
    "Chino 1.0 mm": { Negro: [61, 11], Rojo: [61, 12], Beige: [61, 14], Celeste: [61, 13], Morado: [61, 18], Amarillo: [61, 15], "Caqui oscuro": [61, 16], "Violet red": [61, 17], "Diente de nieve": [61, 19], "Café rojo": [61, 20] },
    "Chino 1.5 mm": { Rojo: [62, 1], Negro: [62, 0] },
  },
  Balines: {
    Lisos: { "3 mm": [58, 0], "4 mm": [58, 1], "5 mm": [58, 11], "6 mm": [58, 2] },
    // el diamantado de 5 mm no está en el catálogo: es la foto del de 6 mm, en un tamaño intermedio
    Diamantados: { "3 mm": [58, 5], "4 mm": [58, 12], "5 mm": [58, 4], "6 mm": [58, 4], "8 mm": [58, 6] },
    Fusco: { "6 mm": [58, 7] },
    Italianos: { "3 mm": [58, 10] },
  },
  // El catálogo trae una foto por medida. Los colores sin foto propia usan la del mismo color en otra medida
  // o, si no existe, la misma bolita con el color cambiado (tercer dato).
  Neoprenos: {
    "Liso 4 mm": { Rojo: [61, 1, "#b31218"], Negro: [61, 0] },
    "Liso 6 mm": { Rojo: [61, 1, "#b31218"], "Azul oscuro": [61, 2], Amarillo: [61, 1, "#dba50a"], Lila: [61, 1], Rosa: [61, 1, "#e79ab0"], Negro: [61, 0] },
    "Liso 8 mm": { Amarillo: [61, 1, "#dba50a"], "Azul oscuro": [61, 2], Rojo: [61, 1, "#b31218"], Negro: [61, 0] },
    "Rayado 6 mm": { Rojo: [61, 3] },
    "Rayado 8 mm": { Amarillo: [61, 4], "Azul oscuro": [61, 4, "#0c1a80"], Rojo: [61, 3], Negro: [61, 4, "#26262a"] },
  },
  Herraje: {
    "Van Cleef": {
      "Van Cleef dorado pequeño": [59, 3], "Van Cleef dorado mediano": [59, 2], "Van Cleef rojo pequeño": [59, 8], "Van Cleef blanco pequeño": [59, 7],
      "Van Cleef negro pequeño": [59, 5], "Van Cleef verde pequeño": [59, 6], "Van Cleef azul pequeño": [59, 4],
    },
    Rolex: { "Corona Rolex mini": [59, 0], "Corona Rolex pequeño": [59, 1], "Centro Rolex": [59, 17] },
    Equinos: { "Equino pequeño": [59, 9], "Equino mediano": [59, 10], "Equino pequeño sin argollas": [59, 12] },
    Santos: { Guadalupe: [58, 13], "San Miguel": [58, 14], "Centro cruz": [59, 14] },
    Otros: { Indio: [59, 11], "Dólar": [59, 13], "Corazón verde vacío": [58, 8], "Colombia (Goldfield)": [58, 9] },
  },
};

if (!fs.existsSync(PDF)) { console.error(`No encuentro el catálogo en: ${PDF}`); process.exit(1); }
const doc = mupdf.Document.openDocument(fs.readFileSync(PDF), "application/pdf");

/** Fotos de una página, con su transparencia, su posición y la parte que se alcanza a ver. */
const paginas = new Map();
function fotosDe(n) {
  if (paginas.has(n)) return paginas.get(n);
  const fotos = [], clips = [];
  const visor = new mupdf.Device({
    clipPath(camino, _regla, ctm) { clips.push([...camino.getBounds(null, ctm)]); },
    clipImageMask() { clips.push(null); },
    popClip() { clips.pop(); },
    fillImage(img, ctm) { fotos.push({ img, ctm: [...ctm], clips: clips.filter(Boolean) }); },
  });
  doc.loadPage(n - 1).run(visor, mupdf.Matrix.identity);
  visor.close();
  paginas.set(n, fotos);
  return fotos;
}

/** La pieza suelta: se queda con lo que se ve en la página y quita restos de las piezas vecinas. */
async function sacarPieza(n, i) {
  const f = fotosDe(n)[i];
  const alfa = await sharp(Buffer.from(f.img.getMask().toPixmap().asPNG())).removeAlpha().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const color = await sharp(Buffer.from(f.img.toPixmap().asPNG())).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = alfa.info, a = alfa.data;
  const [A, B, C, D, E, F] = f.ctm;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H, px = A * u + C * v + E, py = B * u + D * v + F;
    if (f.clips.some(([x0, y0, x1, y1]) => px < x0 || px > x1 || py < y0 || py > y1)) a[y * W + x] = 0;
  }
  const zona = new Int32Array(W * H);
  const vecinos = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
  let zonas = 0, mejor = 0, mayor = 0;
  for (let s = 0; s < W * H; s++) {
    if (a[s] <= 40 || zona[s]) continue;
    zonas++;
    let cuenta = 0;
    const cola = [s]; zona[s] = zonas;
    while (cola.length) {
      const t = cola.pop(); cuenta++;
      for (const d of vecinos) { const j = t + d; if (j >= 0 && j < W * H && Math.abs((j % W) - (t % W)) <= 1 && a[j] > 40 && !zona[j]) { zona[j] = zonas; cola.push(j); } }
    }
    if (cuenta > mayor) { mayor = cuenta; mejor = zonas; }
  }
  // se conserva el borde suave (1 px) para que el contorno no quede dentado
  for (let s = 0; s < W * H; s++) if (zona[s] !== mejor && !vecinos.some((d) => zona[s + d] === mejor)) a[s] = 0;
  const base = await sharp(color.data, { raw: { width: W, height: H, channels: 3 } }).joinChannel(a, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer();
  const giro = (Math.atan2(B, A) * 180) / Math.PI;
  const derecha = Math.abs(giro) > 0.5 ? await sharp(base).rotate(giro, { background: NADA }).png().toBuffer() : base;
  const buf = await sharp(derecha).trim({ background: NADA, threshold: 10 }).png().toBuffer();
  return { buf, escala: Math.hypot(A, B) / W }; // escala: puntos de la página por pixel
}

/** Cambia el color de una bolita conservando sus luces y sombras. */
async function pintar(buf, hex) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const meta = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  const luz = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const luces = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) luces.push(luz(i));
  const media = luces.sort((x, y) => x - y)[Math.floor(luces.length / 2)];
  for (let i = 0; i < data.length; i += 4) { const k = luz(i) / media; for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, Math.round(meta[c] * k)); }
  return sharp(data, { raw: info }).png().toBuffer();
}

// Tamaño del recuadro de cada lista y de la pieza adentro: las medidas más grandes se ven más grandes.
const LIENZO = { Hilo: [192, 192], Balines: [192, 192], Neoprenos: [192, 192], Herraje: [264, 192] };
const bolita = (texto) => 40 + 17 * Number(texto.match(/(\d+) mm/)[1]);
function tamano(lista, grupo, opcion, meta, escala) {
  if (lista === "Balines") return [bolita(opcion), bolita(opcion)];
  if (lista === "Neoprenos") return [bolita(grupo), bolita(grupo)];
  if (lista === "Hilo") return [176, 180];
  return [Math.min(250, Math.round(meta.width * escala * 3)), 180]; // herrajes: a escala entre ellos
}

fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
let total = 0;
for (const [lista, grupos] of Object.entries(MAPA)) for (const [grupo, opciones] of Object.entries(grupos)) for (const [opcion, [pagina, i, color]] of Object.entries(opciones)) {
  const pieza = await sacarPieza(pagina, i);
  const buf = color ? await pintar(pieza.buf, color) : pieza.buf;
  const [w, h] = tamano(lista, grupo, opcion, await sharp(buf).metadata(), pieza.escala);
  const [W, H] = LIENZO[lista];
  const ajustada = await sharp(buf).resize(w, h, { fit: "inside", kernel: "lanczos3" }).png().toBuffer();
  await sharp({ create: { width: W, height: H, channels: 4, background: NADA } })
    .composite([{ input: ajustada, gravity: "centre" }]).webp({ quality: 86, alphaQuality: 90 })
    .toFile(`${DIR}/${slug(`${lista} ${grupo} ${opcion}`)}.webp`);
  total++;
}
console.log(`✔ ${total} fotos en public/img/opciones`);
