// Prepara el logo de Giaro Gold para la web a partir de fuentes/logo-giaro-gold.png (fondo crema):
// - le quita el fondo (transparente),
// - separa el monograma "GG", el nombre "GIARO GOLD" y el lema,
// - crea versiones claras para fondos oscuros, el favicon y la imagen para compartir.
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const UMBRAL = 90; // diferencia con el fondo a partir de la cual el píxel es 100% opaco

async function leer(origen) {
  const { data, info } = await sharp(origen).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const esquina = [data[0], data[1], data[2]]; // color de fondo (esquina superior izquierda)
  return { data, W: info.width, H: info.height, fondo: esquina };
}

const dif = (d, i, f) => Math.max(Math.abs(d[i] - f[0]), Math.abs(d[i + 1] - f[1]), Math.abs(d[i + 2] - f[2]));

/** Bandas horizontales con contenido (monograma, nombre, lema) y su caja. */
function bandas({ data, W, H, fondo }) {
  const res = [];
  let ini = -1;
  for (let y = 0; y <= H; y++) {
    let hay = false;
    if (y < H) for (let x = 0; x < W && !hay; x++) hay = dif(data, (y * W + x) * 3, fondo) > 40;
    if (hay && ini < 0) ini = y;
    if (!hay && ini >= 0) {
      let x0 = W, x1 = 0;
      for (let yy = ini; yy < y; yy++) for (let x = 0; x < W; x++) if (dif(data, (yy * W + x) * 3, fondo) > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      res.push({ x: x0, y: ini, w: x1 - x0 + 1, h: y - ini });
      ini = -1;
    }
  }
  return res;
}

/** Recorta una zona y la vuelve transparente. Si `color` se da, todo se pinta de ese color (para textos). */
async function recortarTransparente(img, caja, destino, { color = null, margen = 4 } = {}) {
  const { data, W, H, fondo } = img;
  const x0 = Math.max(0, caja.x - margen), y0 = Math.max(0, caja.y - margen);
  const x1 = Math.min(W, caja.x + caja.w + margen), y1 = Math.min(H, caja.y + caja.h + margen);
  const w = x1 - x0, h = y1 - y0;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y + y0) * W + (x + x0)) * 3, o = (y * w + x) * 4;
    const a = Math.min(1, dif(data, i, fondo) / UMBRAL);
    for (let c = 0; c < 3; c++) {
      // Se "despega" el color del fondo crema: p = a·c + (1−a)·fondo  →  c = (p − (1−a)·fondo) / a
      const original = a > 0 ? (data[i + c] - (1 - a) * fondo[c]) / a : 0;
      out[o + c] = color ? color[c] : Math.max(0, Math.min(255, Math.round(original)));
    }
    out[o + 3] = Math.round(a * 255);
  }
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toFile(destino);
  return { w, h };
}

/**
 * @returns dimensiones de cada pieza, para escribir width/height en el HTML
 */
export async function prepararMarca(origen, dirSalida, dirRaiz) {
  fs.mkdirSync(dirSalida, { recursive: true });
  const img = await leer(origen);
  const b = bandas(img);
  if (b.length < 2) throw new Error("No pude separar el monograma y el nombre del logo.");
  const [mono, nombre, lema] = b;
  const OLIVA = [74, 59, 22], CLARO = [232, 214, 168];
  const dims = {
    monograma: await recortarTransparente(img, mono, path.join(dirSalida, "monograma.png")),
    nombre: await recortarTransparente(img, nombre, path.join(dirSalida, "nombre.png"), { color: OLIVA }),
    nombreClaro: await recortarTransparente(img, nombre, path.join(dirSalida, "nombre-claro.png"), { color: CLARO }),
  };
  if (lema) {
    dims.lema = await recortarTransparente(img, lema, path.join(dirSalida, "lema.png"), { color: OLIVA });
    await recortarTransparente(img, lema, path.join(dirSalida, "lema-claro.png"), { color: CLARO });
  }

  // Favicon y ícono para el celular: monograma sobre fondo crema
  const fondo = { r: img.fondo[0], g: img.fondo[1], b: img.fondo[2], alpha: 1 };
  const icono = async (lado, archivo) => {
    const m = await sharp(path.join(dirSalida, "monograma.png")).resize(Math.round(lado * 0.8), Math.round(lado * 0.8), { fit: "inside" }).toBuffer();
    await sharp({ create: { width: lado, height: lado, channels: 4, background: fondo } }).composite([{ input: m, gravity: "centre" }]).png().toFile(path.join(dirRaiz, archivo));
  };
  await icono(64, "favicon.png");
  await icono(180, "apple-touch-icon.png");

  // Imagen para compartir el sitio (1200×630): el logo completo centrado sobre crema
  const alto = b[b.length - 1].y + b[b.length - 1].h - mono.y + 40;
  const completo = await sharp(origen).extract({ left: 0, top: Math.max(0, mono.y - 20), width: img.W, height: Math.min(img.H - Math.max(0, mono.y - 20), alto) }).toBuffer();
  await sharp({ create: { width: 1200, height: 630, channels: 4, background: fondo } })
    .composite([{ input: await sharp(completo).resize({ height: 560, fit: "inside", withoutEnlargement: true }).toBuffer(), gravity: "centre" }])
    .flatten({ background: fondo }).jpeg({ quality: 88 }).toFile(path.join(dirSalida, "compartir.jpg"));
  return dims;
}

