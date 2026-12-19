// Prepara las fotos para el sitio: todas en proporción 4:5 y con la joya centrada.
// - Foto con fondo liso (típica foto de producto): se recorta el fondo sobrante y la joya
//   se centra con un margen parejo, sobre el mismo color de fondo.
// - Foto con proporción parecida a 4:5: se ajusta con un recorte mínimo y centrado.
// - Foto muy distinta (cuadrada, muy alargada): se muestra COMPLETA y centrada sobre un fondo
//   suave hecho con la misma foto desenfocada (no se corta la joya).
// - Tejidos (fotos con cojín, maniquí o mano): se busca la joya por sus cuentas doradas y el
//   recorte 4:5 se centra en ella, acercando un poco la foto si la joya está a un lado.
// Los resultados se guardan en .cache/v para no repetir el trabajo en cada construcción.
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { ruta, leerJSON, escribirJSON } from "./util.mjs";

const VERSION = 4; // súbelo si cambias el procesamiento, para regenerar todo
export const PROPORCION = 4 / 5; // ancho / alto
export const DIR_CACHE_IMG = ruta(".cache", "v");
const MANIFIESTO = path.join(DIR_CACHE_IMG, "manifiesto.json");
const GALERIA = { ancho: 1000, alto: 1250 };
const TARJETA = { ancho: 600, alto: 750 };
const PNG = { compressionLevel: 1 };

let manifiesto = null;
function cargarManifiesto() {
  if (!manifiesto) {
    fs.mkdirSync(DIR_CACHE_IMG, { recursive: true });
    manifiesto = leerJSON(MANIFIESTO, {});
  }
  return manifiesto;
}
export function guardarManifiesto() {
  if (manifiesto) escribirJSON(MANIFIESTO, manifiesto);
}

/** ¿El borde de la foto es de un solo color? Devuelve también ese color. */
async function analizarBorde(buf) {
  const N = 64, G = 3;
  const { data } = await sharp(buf).resize(N, N, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const borde = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (x < G || y < G || x >= N - G || y >= N - G) {
      const i = (y * N + x) * 3;
      borde.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  const media = [0, 1, 2].map((c) => borde.reduce((s, p) => s + p[c], 0) / borde.length);
  const cerca = borde.filter((p) => Math.hypot(p[0] - media[0], p[1] - media[1], p[2] - media[2]) < 20).length / borde.length;
  return { uniforme: cerca > 0.92, fondo: { r: Math.round(media[0]), g: Math.round(media[1]), b: Math.round(media[2]) } };
}

/** Foto de producto con fondo liso → joya centrada con margen. Devuelve null si no aplica. */
async function centrarSobreFondo(buf, W, H, fondo) {
  let t;
  try {
    t = await sharp(buf).trim({ background: fondo, threshold: 24 }).png(PNG).toBuffer({ resolveWithObject: true });
  } catch {
    return null; // la imagen es toda del mismo color
  }
  const cw = t.info.width, ch = t.info.height;
  const izq = Math.abs(t.info.trimOffsetLeft || 0), arr = Math.abs(t.info.trimOffsetTop || 0);
  // Si la joya toca algún borde (p. ej. una cadena que sale de la foto), no se puede "flotar": se descarta.
  const tocaBorde = izq <= 2 || arr <= 2 || izq + cw >= W - 2 || arr + ch >= H - 2;
  if (tocaBorde || cw < 12 || ch < 12) return null;
  // Lienzo 4:5 donde la joya ocupa como máximo ~72% del ancho / ~76% del alto,
  // sin ampliar demasiado las joyas muy pequeñas (mínimo 45% del ancho original).
  const ancho = Math.round(Math.max(cw / 0.72, (ch / 0.76) * PROPORCION, W * 0.45));
  const alto = Math.round(ancho / PROPORCION);
  const l = Math.floor((ancho - cw) / 2), a = Math.floor((alto - ch) / 2);
  const extendida = await sharp(t.data)
    .extend({ left: l, right: ancho - cw - l, top: a, bottom: Math.max(0, alto - ch - a), background: fondo })
    .png(PNG).toBuffer();
  return sharp(extendida).resize(GALERIA.ancho, GALERIA.alto, { fit: "fill" }).png(PNG).toBuffer();
}

/**
 * Busca la joya en la foto por sus cuentas doradas (tono dorado, color intenso y brillo con contraste)
 * y devuelve su caja en fracciones de la foto, o null si no se encuentra con seguridad
 * (p. ej. una pared beige o una base dorada que confunde la búsqueda).
 */
export async function buscarJoya(buf, W, H) {
  const w = 200, h = Math.max(20, Math.round((200 * H) / W));
  const { data } = await sharp(buf).resize(w, h, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * data[i * 3] + 0.587 * data[i * 3 + 1] + 0.114 * data[i * 3 + 2];
  const oro = new Uint8Array(w * h);
  let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max !== r || g < b || max < 0.35 * 255 || (max - min) / max < 0.3) continue;
    const tono = (60 * (g - b)) / (max - min);
    if (tono < 18 || tono > 60) continue;
    let contraste = 0;
    for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) contraste = Math.max(contraste, Math.abs(lum[i + yy * w + xx] - lum[i]));
    if (contraste < 14) continue;
    oro[i] = 1; n++;
  }
  const fraccion = n / (w * h);
  if (fraccion < 0.003 || fraccion > 0.12) return null;
  // Densidad (suma en una ventana de ~12% del ancho): se queda con la zona principal de la joya
  // y descarta brillos sueltos (bordes de madera, reflejos).
  const R = Math.round(w * 0.06);
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, fila = 0; x < w; x++) {
    fila += oro[y * w + x];
    integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + fila;
  }
  const densidad = (x, y) => {
    const x0 = Math.max(0, x - R), y0 = Math.max(0, y - R), x1 = Math.min(w, x + R + 1), y1 = Math.min(h, y + R + 1);
    return integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
  };
  let pico = 0;
  const dens = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) if (oro[i]) { dens[i] = densidad(i % w, Math.floor(i / w)); pico = Math.max(pico, dens[i]); }
  const xs = [], ys = [];
  for (let i = 0; i < w * h; i++) if (oro[i] && dens[i] >= pico * 0.3) { xs.push((i % w) / w); ys.push(Math.floor(i / w) / h); }
  if (xs.length < 15) return null;
  const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  return { x0: q(xs, 0.02), x1: q(xs, 0.98), y0: q(ys, 0.02), y1: q(ys, 0.98) };
}

/**
 * Ventana 4:5 centrada en la joya. Se usa la ventana más grande posible (sin acercar) y solo se
 * acerca la foto lo necesario para centrarla, como máximo 1,5 veces, sin cortar la joya.
 * `foco` (opcional, de ajustes.json) fija a mano el centro {x, y} y el acercamiento {zoom}.
 */
export function ventanaJoya(W, H, joya, foco = {}) {
  const hMax = Math.min(H, W / PROPORCION);
  const cx = (foco.x ?? (joya.x0 + joya.x1) / 2) * W;
  const cy = (foco.y ?? (joya.y0 + joya.y1) / 2) * H;
  let hv;
  if (foco.zoom) {
    hv = hMax / Math.min(Math.max(foco.zoom, 1), 2);
  } else {
    const hJoya = Math.max((joya.y1 - joya.y0) * H * 1.3, ((joya.x1 - joya.x0) * W * 1.3) / PROPORCION);
    const hCentrada = Math.min(2 * cy, 2 * (H - cy), (2 * cx) / PROPORCION, (2 * (W - cx)) / PROPORCION);
    const hMin = Math.max(hMax / 1.5, Math.min(hJoya, hMax));
    hv = Math.max(hMin, Math.min(hMax, hCentrada));
  }
  const wv = hv * PROPORCION;
  const left = Math.round(Math.min(Math.max(cx - wv / 2, 0), W - wv));
  const top = Math.round(Math.min(Math.max(cy - hv / 2, 0), H - hv));
  return { left, top, width: Math.min(W - left, Math.round(wv)), height: Math.min(H - top, Math.round(hv)) };
}

/** Foto general → 4:5 centrada, sin cortar la joya cuando la proporción es muy distinta. */
async function encuadrar(buf, W, H) {
  const diferencia = Math.abs(Math.log(W / H / PROPORCION));
  if (diferencia <= 0.15) {
    // Proporción casi igual: recorte mínimo, centrado.
    return sharp(buf).resize(GALERIA.ancho, GALERIA.alto, { fit: "cover", position: "centre" }).png(PNG).toBuffer();
  }
  if (diferencia <= 0.25) {
    // Fotos cuadradas: se recorta ~10% por lado, centrando la zona con más detalle (la joya).
    return sharp(buf).resize(GALERIA.ancho, GALERIA.alto, { fit: "cover", position: sharp.strategy.entropy }).png(PNG).toBuffer();
  }
  const fondo = await sharp(buf)
    .resize(GALERIA.ancho, GALERIA.alto, { fit: "cover" })
    .blur(36).modulate({ brightness: 1.04, saturation: 0.8 })
    .png(PNG).toBuffer();
  const frente = await sharp(buf).resize(GALERIA.ancho, GALERIA.alto, { fit: "inside" }).png(PNG).toBuffer();
  return sharp(fondo).composite([{ input: frente, gravity: "centre" }]).png(PNG).toBuffer();
}

/**
 * Procesa una imagen de public/ y devuelve los nombres de archivo generados en .cache/v
 * @param {string} origen ruta absoluta de la imagen
 * @param {{recorte?: number, centrarJoya?: boolean, foco?: object}} opciones
 *   recorte: fracción a quitar de cada lado (marcos de Canva);
 *   centrarJoya: buscar la joya y centrar el recorte en ella (tejidos);
 *   foco: encuadre fijado a mano {x, y, zoom} (ajustes.json → encuadre).
 */
export async function prepararImagen(origen, { recorte = 0, centrarJoya = false, foco = null } = {}) {
  const m = cargarManifiesto();
  const rel = path.relative(ruta(), origen).replace(/\\/g, "/");
  const base = rel.replace(/^public\/img\//, "").replace(/\.\w+$/, "").replace(/[\\/]/g, "_");
  const salida = { galeria: `${base}-g.webp`, tarjeta: `${base}-c.webp` };
  const mtime = fs.statSync(origen).mtimeMs;
  const previo = m[rel];
  const clave = JSON.stringify({ centrarJoya, foco });
  if (previo && previo.version === VERSION && previo.mtime === mtime && previo.recorte === recorte && (previo.clave ?? JSON.stringify({ centrarJoya: false, foco: null })) === clave &&
      fs.existsSync(path.join(DIR_CACHE_IMG, salida.galeria)) && fs.existsSync(path.join(DIR_CACHE_IMG, salida.tarjeta))) {
    return { ...salida, uniforme: previo.uniforme };
  }

  let buf = await sharp(origen).png(PNG).toBuffer();
  let { width: W, height: H } = await sharp(buf).metadata();
  if (recorte > 0) {
    const dx = Math.round(W * recorte), dy = Math.round(H * recorte);
    buf = await sharp(buf).extract({ left: dx, top: dy, width: W - 2 * dx, height: H - 2 * dy }).png(PNG).toBuffer();
    W -= 2 * dx; H -= 2 * dy;
  }

  const { uniforme, fondo } = await analizarBorde(buf);
  let lienzo = uniforme ? await centrarSobreFondo(buf, W, H, fondo) : null;
  const centrada = Boolean(lienzo);
  if (!lienzo && (centrarJoya || foco)) {
    const joya = (await buscarJoya(buf, W, H)) || (foco ? { x0: 0.5, x1: 0.5, y0: 0.5, y1: 0.5 } : null);
    if (joya) {
      lienzo = await sharp(buf).extract(ventanaJoya(W, H, joya, foco || {}))
        .resize(GALERIA.ancho, GALERIA.alto, { fit: "fill", kernel: "lanczos3" }).png(PNG).toBuffer();
    }
  }
  if (!lienzo) lienzo = await encuadrar(buf, W, H);

  await sharp(lienzo).webp({ quality: 80 }).toFile(path.join(DIR_CACHE_IMG, salida.galeria));
  await sharp(lienzo).resize(TARJETA.ancho, TARJETA.alto).webp({ quality: 76 }).toFile(path.join(DIR_CACHE_IMG, salida.tarjeta));
  m[rel] = { version: VERSION, mtime, recorte, clave, uniforme: centrada };
  return { ...salida, uniforme: centrada };
}
