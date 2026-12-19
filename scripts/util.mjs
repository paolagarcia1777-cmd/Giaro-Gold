import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const ruta = (...p) => path.join(RAIZ, ...p);

export function leerJSON(archivo, porDefecto = null) {
  if (!fs.existsSync(archivo)) return porDefecto;
  return JSON.parse(fs.readFileSync(archivo, "utf8"));
}

export function escribirJSON(archivo, datos) {
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(archivo, JSON.stringify(datos, null, 2) + "\n", "utf8");
}

export function slug(texto) {
  return String(texto)
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Quita etiquetas HTML y entidades comunes (para descripciones de WooCommerce). */
export function textoPlano(html = "") {
  return String(html)
    // Shortcodes de WordPress, p. ej. [waorder phone="57..."] (traen datos del mayorista: se eliminan)
    .replace(/\[\/?[a-z_][^\]]*\]/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#8217;/g, "'").replace(/&#8211;/g, "–").replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

/** Ejecuta tareas asíncronas con un límite de concurrencia. */
export async function enParalelo(items, limite, fn) {
  const resultados = new Array(items.length);
  let i = 0;
  const trabajadores = Array.from({ length: Math.min(limite, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      resultados[k] = await fn(items[k], k);
    }
  });
  await Promise.all(trabajadores);
  return resultados;
}
