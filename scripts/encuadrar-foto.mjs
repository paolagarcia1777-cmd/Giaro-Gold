// Deja una foto en formato 4:5 con la joya centrada en la altura, sin cortarla.
// Recorta lo que sobra de un lado y alarga el fondo (difuminado) por el lado que falta.
//
// Uso:  node scripts/encuadrar-foto.mjs <foto-original> <foto-final.jpg> <altura-de-la-joya> [desde,hasta]
//   altura-de-la-joya  fila (en píxeles de la foto original) donde está el centro de la joya
//   desde,hasta        (opcional) filas útiles de la foto, para dejar fuera algo que no va (otra joya, un borde)
// Ejemplo: node scripts/encuadrar-foto.mjs fuentes/fotos-originales/GG-077.jpg public/img/fotos/GG-077.jpg 137 28,768
import sharp from "sharp";

const [, , origen, destino, centroArg, filasArg] = process.argv;
if (!origen || !destino || !centroArg) {
  console.error("Uso: node scripts/encuadrar-foto.mjs <foto-original> <foto-final.jpg> <altura-de-la-joya> [desde,hasta]");
  process.exit(1);
}
const { width: W, height: H } = await sharp(origen).rotate().metadata();
const alto = Math.round((W * 5) / 4); // alto de un 4:5 con el mismo ancho
const centro = Number(centroArg);
let [desde, hasta] = (filasArg || `0,${H}`).split(",").map(Number);

// Cuánto fondo falta arriba y abajo para que la joya quede en el centro
let arriba = Math.round(alto / 2 - (centro - desde));
let abajo = alto - (hasta - desde) - arriba;
if (arriba < 0) { desde -= arriba; abajo += arriba; arriba = 0; }
if (abajo < 0) { hasta += abajo; arriba += abajo; abajo = 0; }
if (arriba < 0) { desde -= arriba; arriba = 0; }

const util = await sharp(origen).rotate().extract({ left: 0, top: desde, width: W, height: hasta - desde }).toBuffer();
// Fondo: la foto alargada repitiendo sus bordes, y difuminada
const fondo = await sharp(await sharp(util).extend({ top: arriba, bottom: abajo, extendWith: "copy" }).toBuffer()).blur(18).toBuffer();
// Encima, la foto nítida con un borde suave donde empieza lo alargado
const F = 70, h = hasta - desde;
const mascara = `<svg width="${W}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="${arriba ? 0 : 1}"/><stop offset="${F / h}" stop-color="#fff"/>
  <stop offset="${1 - F / h}" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="${abajo ? 0 : 1}"/>
</linearGradient></defs><rect width="${W}" height="${h}" fill="url(#g)"/></svg>`;
const nitida = await sharp(util).ensureAlpha().composite([{ input: Buffer.from(mascara), blend: "dest-in" }]).png().toBuffer();
await sharp(fondo).composite([{ input: nitida, top: arriba, left: 0 }]).jpeg({ quality: 92, mozjpeg: true }).toFile(destino);
console.log(`✔ ${destino} (${W}×${alto}): joya centrada; fondo alargado ${arriba}px arriba y ${abajo}px abajo.`);
