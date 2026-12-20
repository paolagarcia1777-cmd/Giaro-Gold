// Construye el sitio estático en dist/ a partir de data/productos.json y config/negocio.json.
// Uso: npm run construir
// - Dos colecciones separadas: /tejidos/ (tejidos propios) y /joyas/ (mayorista, por encargo),
//   y una página propia para cada categoría (/joyas/dijes/, /tejidos/anillos/, …).
// - dist/data/productos.json es la versión PÚBLICA: sin costo del mayorista ni URL de origen.
// - Una página por producto (SEO + vista previa al compartir en WhatsApp/Instagram).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { ruta, leerJSON, enParalelo, slug } from "./util.mjs";
import { prepararImagen, guardarManifiesto, DIR_CACHE_IMG } from "./imagenes.mjs";
import { prepararMarca } from "./marca.mjs";

const DIST = ruta("dist");
const CACHE_OG = ruta(".cache", "og");
const N = leerJSON(ruta("config", "negocio.json"));
const datos = leerJSON(ruta("data", "productos.json"));
const ajustes = leerJSON(ruta("data", "ajustes.json"), {});
if (!datos) { console.error("Falta data/productos.json. Corre primero: npm run precios"); process.exit(1); }
const LOGO = ruta("fuentes", "logo-giaro-gold.png");
if (!fs.existsSync(LOGO)) { console.error("Falta el logo en fuentes/logo-giaro-gold.png"); process.exit(1); }

const URL = N.url_sitio.replace(/\/$/, "");
const SEDE = N.ciudades_atencion.join(" y ");
const ENVIO_GRATIS = `Envío gratis ${N.zona_envio_gratis}`; // corto, sin nombrar cada municipio (la lista completa sale al elegir la ciudad)

const COL = {
  propio: {
    tipo: "propio", ruta: "/tejidos/", nombre: "Tejidos",
    lema: "Tejidos en oro laminado 18k", entrega: "Entrega inmediata", sello: N.entrega_inmediata,
    descripcion: "Pulseras y anillos tejidos a mano por nosotras, listos para entregarte. Los enviamos nosotras mismas.",
  },
  encargo: {
    tipo: "encargo", ruta: "/joyas/", nombre: "Joyas",
    lema: "Joyas en oro laminado 18k", entrega: `Tiempo de entrega: ${N.entrega_encargo_dias}`,
    sello: `Tiempo de entrega: ${N.entrega_encargo_dias}`,
    descripcion: "Cadenas, dijes, aretes, candongas, pulseras y más en oro laminado 18k. Haces tu pedido y te lo traemos.",
  },
};

// ---------- utilidades de plantilla ----------
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const miles = (v) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const cop = (v) => (v == null ? "Precio a consultar" : "$" + miles(v));
const jsonSeguro = (o) => JSON.stringify(o).replace(/</g, "\\u003c");
const enlaceWA = (texto) => `https://wa.me/${N.whatsapp}?text=${encodeURIComponent(texto)}`;
const recortar = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);
const telefonoVisible = N.whatsapp.replace(/^57(\d{3})(\d{3})(\d{4})$/, "+57 $1 $2 $3");

// ---------- limpiar y copiar estáticos ----------
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, "assets"), { recursive: true });
fs.cpSync(ruta("public"), DIST, {
  recursive: true,
  // las fotos originales no se publican: solo las versiones procesadas (img/v)
  // (tampoco las páginas completas del catálogo: en Arma tu pulsera se muestra cada pieza suelta, de img/opciones)
  filter: (src) => !/[\\/]img[\\/](tejidos|encargo|fotos|arma-tu-pulsera)([\\/]|$)/.test(src),
});

// ---------- logo: monograma, nombre, favicon e imagen para compartir ----------
const MARCA = await prepararMarca(LOGO, path.join(DIST, "img", "marca"), DIST);

// ---------- imágenes: todas 4:5 y centradas ----------
const visibles = datos.productos.filter((p) => p.visible);
const fuentes = [...new Set(visibles.flatMap((p) => p.imagenes))];
// Encuadre fijado a mano (ajustes.json → encuadre: {"GG-005": {"x": 0.6, "y": 0.5, "zoom": 1.3}})
const focoDe = new Map();
for (const p of visibles) if (ajustes.encuadre?.[p.id]) for (const img of p.imagenes) focoDe.set(img, ajustes.encuadre[p.id]);
// Las fotos de las joyas hechas a mano (del PDF o nuevas, en img/fotos/) se recortan centrando la joya.
const dePropio = new Set(visibles.filter((p) => p.tipo === "propio").flatMap((p) => p.imagenes));
const procesadas = new Map();
let hechas = 0;
console.log(`Preparando ${fuentes.length} imágenes (la primera vez tarda un poco)…`);
await enParalelo(fuentes, 4, async (img) => {
  const delPDF = img.startsWith("img/tejidos/"); // las del PDF traen un marco de Canva que se quita
  procesadas.set(img, await prepararImagen(ruta("public", img), { recorte: delPDF ? 0.025 : 0, centrarJoya: dePropio.has(img), foco: focoDe.get(img) || null }));
  if (++hechas % 100 === 0) console.log(`  ${hechas}/${fuentes.length}`);
});
guardarManifiesto();
fs.mkdirSync(path.join(DIST, "img", "v"), { recursive: true });

const fotoLisa = new Set(); // productos cuya foto principal es "de producto" (fondo liso, joya centrada)
const fotosAmbiente = new Map(); // id → primera foto con modelo o escenario (para la portada)
const productos = visibles.map((p) => {
  const imgs = p.imagenes.map((i) => procesadas.get(i));
  // Para la tarjeta se prefiere la foto de producto (fondo liso): el catálogo se ve más uniforme.
  const k = Math.max(0, imgs.findIndex((i) => i.uniforme));
  const ordenadas = [imgs[k], ...imgs.filter((_, j) => j !== k)];
  if (ordenadas[0].uniforme) fotoLisa.add(p.id);
  const ambiente = ordenadas.find((i) => !i.uniforme);
  if (ambiente) fotosAmbiente.set(p.id, `img/v/${ambiente.galeria}`);
  for (const i of ordenadas) fs.copyFileSync(path.join(DIR_CACHE_IMG, i.galeria), path.join(DIST, "img", "v", i.galeria));
  fs.copyFileSync(path.join(DIR_CACHE_IMG, ordenadas[0].tarjeta), path.join(DIST, "img", "v", ordenadas[0].tarjeta));
  // Lista blanca de campos públicos: nunca sale el costo ni la URL del mayorista.
  return {
    id: p.id, tipo: p.tipo, nombre: p.nombre, referencia: p.referencia, categoria: p.categoria,
    descripcion: p.descripcion || "",
    imagenes: ordenadas.map((i) => `img/v/${i.galeria}`),
    miniatura: `img/v/${ordenadas[0].tarjeta}`,
    precio_venta: p.precio_venta ?? null, disponible: p.disponible, destacado: p.destacado, slug: p.slug,
  };
});
const porId = new Map(productos.map((p) => [p.id, p]));
const deTipo = (tipo) => productos.filter((p) => p.tipo === tipo);
// Orden por defecto (el mismo que usa app.js): disponibles primero, luego destacados.
const ordenBase = (lista) => [...lista].sort((a, b) => (b.disponible - a.disponible) || (b.destacado - a.destacado));

// ---------- categorías (cada una con su propia página) ----------
const CATEGORIAS = Object.fromEntries(Object.keys(COL).map((tipo) => {
  const lista = deTipo(tipo);
  const cats = [...new Set(lista.map((p) => p.categoria))].map((nombre) => {
    const enCat = lista.filter((p) => p.categoria === nombre);
    // Foto del círculo: la elegida en ajustes.json (portada.categorias) o una joya destacada
    const elegida = enCat.find((x) => x.id === ajustes.portada?.categorias?.[`${COL[tipo].nombre} · ${nombre}`]);
    const p = elegida || enCat.find((x) => x.destacado) || enCat.find((x) => fotoLisa.has(x.id) && x.disponible) || enCat[0];
    return { tipo, nombre, slug: slug(nombre), ruta: `${COL[tipo].ruta}${slug(nombre)}/`, foto: p.miniatura, total: enCat.length };
  }).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, "es"));
  return [tipo, cats];
}));
const categoriaDe = (p) => CATEGORIAS[p.tipo].find((c) => c.nombre === p.categoria);

// ---------- assets ----------
const css = fs.readFileSync(ruta("src", "estilos.css"), "utf8");
const js = fs.readFileSync(ruta("src", "app.js"), "utf8");
const configJS = `window.NEGOCIO=${jsonSeguro({
  marca: N.marca, whatsapp: N.whatsapp, ciudades_envio_gratis: N.ciudades_envio_gratis,
  otras_ciudades: N.otras_ciudades, mensaje_otras_ciudades: N.mensaje_otras_ciudades,
  entrega_encargo_dias: N.entrega_encargo_dias,
  categorias: Object.fromEntries(Object.entries(CATEGORIAS).map(([t, cs]) => [t, Object.fromEntries(cs.map((c) => [c.nombre, c.ruta]))])),
})};`;
// Decoración de Navidad (ajustes.json → navidad): el inicio y el gorrito del logo en todas las páginas, hasta la fecha indicada, inclusive (hora de Colombia)
const finNavidad = ajustes.navidad?.activa ? new Date(Date.parse(ajustes.navidad.hasta + "T00:00:00-05:00") + 864e5) : null;
if (finNavidad && Number.isNaN(+finNavidad)) { console.error('ajustes.json → navidad.hasta debe ser una fecha como "2027-01-06"'); process.exit(1); }
const NAVIDAD = finNavidad && new Date() < finNavidad ? { fin: finNavidad.toISOString(), css: fs.readFileSync(ruta("src", "navidad.css"), "utf8"), js: fs.readFileSync(ruta("src", "navidad.js"), "utf8") } : null;
const version = crypto.createHash("md5").update(css + js + configJS + (NAVIDAD ? NAVIDAD.css + NAVIDAD.js : "")).digest("hex").slice(0, 8);
fs.writeFileSync(path.join(DIST, "assets", "estilos.css"), css);
fs.writeFileSync(path.join(DIST, "assets", "app.js"), js);
if (NAVIDAD) for (const ext of ["css", "js"]) fs.writeFileSync(path.join(DIST, "assets", "navidad." + ext), NAVIDAD[ext]);
fs.writeFileSync(path.join(DIST, "assets", "config.js"), configJS);
fs.mkdirSync(path.join(DIST, "data"), { recursive: true });
fs.writeFileSync(path.join(DIST, "data", "productos.json"), JSON.stringify({ productos }));

// ---------- imágenes para vista previa (Open Graph necesita JPG) ----------
fs.mkdirSync(CACHE_OG, { recursive: true });
fs.mkdirSync(path.join(DIST, "img", "og"), { recursive: true });
async function imagenOG(rutaGaleria, nombre) {
  const fuente = path.join(DIST, rutaGaleria);
  const destino = path.join(CACHE_OG, `${nombre}.jpg`);
  if (!fs.existsSync(destino) || fs.statSync(destino).mtimeMs < fs.statSync(path.join(DIR_CACHE_IMG, path.basename(fuente))).mtimeMs) {
    await sharp(fuente).resize(800, 800, { fit: "cover" }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toFile(destino);
  }
  fs.copyFileSync(destino, path.join(DIST, "img", "og", `${nombre}.jpg`));
  return `/img/og/${nombre}.jpg`;
}
const ogProducto = new Map();
await enParalelo(productos, 6, async (p) => ogProducto.set(p.id, await imagenOG(p.imagenes[0], p.id.toLowerCase())));
const OG_SITIO = { src: "/img/marca/compartir.jpg", ancho: 1200, alto: 630 };

// ---------- carrusel del inicio (tejidos) ----------
// Las joyas se eligen en ajustes.json → portada.carrusel; si no hay, se usan las primeras disponibles.
const portada = ajustes.portada || {};
const idsCarrusel = [portada.carrusel].flat().filter(Boolean);
const joyasCarrusel = (idsCarrusel.length
  ? idsCarrusel.map((id) => porId.get(id)).filter((p) => p && p.disponible)
  : ordenBase(deTipo("propio").filter((p) => p.disponible)).slice(0, 12));

// ---------- íconos (línea fina) ----------
const svg = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
const IC = {
  wa: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4C2.7 15.6 2.2 13.8 2.2 12 2.2 6.6 6.6 2.2 12 2.2S21.8 6.6 21.8 12 17.4 21.8 12 21.8zM12 0C5.4 0 0 5.4 0 12c0 2.1.6 4.2 1.6 6L0 24l6.2-1.6c1.8 1 3.8 1.5 5.8 1.5 6.6 0 12-5.4 12-12S18.6 0 12 0z"/></svg>`,
  bolsa: svg(`<path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>`),
  bolsaMas: svg(`<path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/><path d="M12 11.5v5M9.5 14h5"/>`),
  menu: svg(`<path d="M3.5 7h17M3.5 12h17M3.5 17h17"/>`),
  cerrar: svg(`<path d="M6 6l12 12M18 6L6 18"/>`),
  buscar: svg(`<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/>`),
  abajo: svg(`<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>`),
  ig: svg(`<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="12" cy="12" r="3.8"/><circle cx="17.2" cy="6.8" r=".6" fill="currentColor"/>`),
  tt: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.53.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>`,
  fb: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8h3V4h-3c-2.8 0-4 1.7-4 4.3V10H7v4h3v8h4v-8h3l1-4h-4V8.6c0-.4.2-.6.6-.6z"/></svg>`,
  gmail: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z"/></svg>`,
  destello: svg(`<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.4 2.4M15.3 15.3l2.4 2.4M6.3 17.7l2.4-2.4M15.3 8.7l2.4-2.4"/>`),
  camion: svg(`<path d="M2.5 6.5h11v9.5h-11zM13.5 9.5h4l3 3.2V16h-7"/><circle cx="6.5" cy="17.5" r="1.7"/><circle cx="17" cy="17.5" r="1.7"/>`),
  escudo: svg(`<path d="M12 3l7.5 2.8v5.6c0 4.4-3.2 8.2-7.5 9.1-4.3-.9-7.5-4.7-7.5-9.1V5.8z"/><path d="M8.8 12l2.2 2.2 4.2-4.4"/>`),
  foto: svg(`<path d="M4 7.5h3.6L9 5.5h6l1.4 2H20v11H4z"/><circle cx="12" cy="12.8" r="3.4"/>`),
  reloj: svg(`<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`),
  pago: svg(`<rect x="3" y="5.5" width="18" height="13" rx="1.5"/><path d="M3 10h18M7 15h3"/>`),
  mano: svg(`<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v7.5c0 4-2.5 6.5-6 6.5-2.6 0-4.2-1.4-5.4-3.4L3.8 13.5a1.4 1.4 0 0 1 2.3-1.6L8 14"/>`),
  flecha: svg(`<path d="M4 12h15M13.5 6.5L19 12l-5.5 5.5"/>`),
  izq: svg(`<path d="M14.5 5.5L8 12l6.5 6.5"/>`),
  der: svg(`<path d="M9.5 5.5L16 12l-6.5 6.5"/>`),
};

// ---------- logo ----------
const imgMarca = (archivo, d, clase, alt = "") => `<img class="${clase}" src="/img/marca/${archivo}" alt="${alt}" width="${d.w}" height="${d.h}">`;
const logo = (variante = "") => `<span class="logo ${variante}">${imgMarca("monograma.png", MARCA.monograma, "logo__mono")}${imgMarca(variante.includes("claro") ? "nombre-claro.png" : "nombre.png", MARCA.nombre, "logo__nombre", esc(N.marca))}</span>`;

// ---------- menú ----------
const PAGINAS = [
  ["/como-comprar/", "Cómo comprar"],
  ["/envios-y-garantia/", "Envíos y garantía"],
  ["/contacto/", "Contacto"],
];
const actual = (h, activo) => (h === activo ? ' aria-current="page"' : "");
const navEscritorio = (activo) => `<ul class="contenedor nav__lista">
  <li><a href="/"${actual("/", activo)}>Inicio</a></li>
  ${["propio", "encargo"].map((tipo) => `<li class="nav__item">
    <a href="${COL[tipo].ruta}"${actual(COL[tipo].ruta, activo)}>${COL[tipo].nombre}${IC.abajo}</a>
    <div class="submenu${CATEGORIAS[tipo].length > 6 ? " submenu--columnas" : ""}">
      <a class="submenu__todo" href="${COL[tipo].ruta}">Ver todo</a>
      ${CATEGORIAS[tipo].map((c) => `<a href="${c.ruta}">${esc(c.nombre)}</a>`).join("")}
    </div>
  </li>`).join("")}
  <li><a href="/arma-tu-pulsera/"${actual("/arma-tu-pulsera/", activo)}>Arma tu pulsera</a></li>
  ${PAGINAS.map(([h, t]) => `<li><a href="${h}"${actual(h, activo)}>${t}</a></li>`).join("")}
</ul>`;
const menuMovil = (activo) => `<ul class="menu-movil">
  <li><a href="/"${actual("/", activo)}>Inicio</a></li>
  ${["propio", "encargo"].map((tipo) => `<li><details name="menu-movil"${COL[tipo].ruta === activo ? " open" : ""}>
    <summary>${COL[tipo].nombre}${IC.abajo}</summary>
    <div class="menu-movil__sub">
      <a href="${COL[tipo].ruta}">Ver todo</a>
      ${CATEGORIAS[tipo].map((c) => `<a href="${c.ruta}">${esc(c.nombre)}</a>`).join("")}
    </div>
  </details></li>`).join("")}
  <li><a href="/arma-tu-pulsera/"${actual("/arma-tu-pulsera/", activo)}>Arma tu pulsera</a></li>
  ${PAGINAS.map(([h, t]) => `<li><a href="${h}"${actual(h, activo)}>${t}</a></li>`).join("")}
</ul>`;

const bloqueCiudad = (id) => `
  <div class="ciudad">
    <label class="etiqueta-campo" for="${id}">Ciudad de entrega</label>
    <select id="${id}" class="campo" data-ciudad></select>
    <input class="campo" data-ciudad-otra type="text" placeholder="Escribe tu ciudad" aria-label="Escribe tu ciudad" hidden>
    <p class="error" hidden>Elige tu ciudad para enviar el pedido.</p>
    <p class="envio-insignia" hidden></p>
  </div>`;

const FRANJA = ["Joyas en oro laminado 18k", ENVIO_GRATIS, "Pide fácil por WhatsApp"];

function layout({ titulo, descripcion, ruta: rutaPagina, imagen = null, contenido, tipoOG = "website", extraHead = "", activo = rutaPagina, productosPagina = null }) {
  const tituloCompleto = rutaPagina === "/" ? `${N.marca} · Joyería en oro laminado 18k en ${SEDE}` : `${titulo} · ${N.marca}`;
  const canonica = URL + rutaPagina;
  const og = imagen ? { src: imagen, ancho: 800, alto: 800 } : OG_SITIO;
  const redes = [
    N.instagram && `<a class="icono-btn" href="${esc(N.instagram)}" target="_blank" rel="noopener" aria-label="Instagram">${IC.ig}</a>`,
    N.tiktok && `<a class="icono-btn icono-btn--tt" href="${esc(N.tiktok)}" target="_blank" rel="noopener" aria-label="TikTok">${IC.tt}</a>`,
    N.facebook && `<a class="icono-btn" href="${esc(N.facebook)}" target="_blank" rel="noopener" aria-label="Facebook">${IC.fb}</a>`,
    `<a class="icono-btn" href="${enlaceWA(`Hola ${N.marca}, vengo de la página web.`)}" target="_blank" rel="noopener" aria-label="WhatsApp">${IC.wa}</a>`,
    N.correo && `<a class="icono-btn icono-btn--gmail" href="mailto:${esc(N.correo)}" title="${esc(N.correo)}" aria-label="Correo: ${esc(N.correo)}">${IC.gmail}</a>`,
  ].filter(Boolean).join("");
  const franja = FRANJA.map((t) => `<span>${esc(t)}</span>`).join("");
  return `<!DOCTYPE html>
<html lang="es-CO">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(tituloCompleto)}</title>
<meta name="description" content="${esc(descripcion)}">
<link rel="canonical" href="${esc(canonica)}">
<meta name="theme-color" content="#17140f">
<meta property="og:type" content="${tipoOG}">
<meta property="og:site_name" content="${esc(N.marca)}">
<meta property="og:locale" content="es_CO">
<meta property="og:title" content="${esc(tituloCompleto)}">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:url" content="${esc(canonica)}">
<meta property="og:image" content="${esc(URL + og.src)}">
<meta property="og:image:width" content="${og.ancho}">
<meta property="og:image:height" content="${og.alto}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/assets/estilos.css?v=${version}">${NAVIDAD ? `
<script>if(new Date()<new Date("${NAVIDAD.fin}"))document.documentElement.classList.add("navidad")</script>
<link rel="stylesheet" href="/assets/navidad.css?v=${version}">` : ""}
${extraHead}
</head>
<body>
<a class="saltar" href="#principal">Saltar al contenido</a>
<div class="franja"><p class="oculto">${esc(FRANJA.join(". "))}.</p><div class="franja__pista" aria-hidden="true">${franja.repeat(6)}</div></div>
<header class="cabecera" id="cabecera">
  <div class="contenedor cabecera__fila">
    <div class="cabecera__izq">
      <button class="icono-btn solo-movil" data-abrir-menu aria-label="Abrir menú" aria-controls="cajon-menu" aria-expanded="false">${IC.menu}</button>
    </div>
    <a class="logo-enlace" href="/" aria-label="${esc(N.marca)}, inicio">${logo()}</a>
    <div class="cabecera__der">
      <form class="buscador-cab" id="buscador-cab" action="/catalogo/" method="get" role="search">
        <input class="buscador-cab__campo" name="q" type="search" autocomplete="off" aria-label="Buscar joyas por nombre o referencia" enterkeyhint="search">
        <button class="icono-btn" type="submit" aria-label="Buscar">${IC.buscar}</button>
        <div class="sugerencias" id="sugerencias" hidden></div>
      </form>
      <button class="icono-btn" type="button" data-abrir-busqueda aria-label="Buscar joyas" aria-controls="buscador-cab" aria-expanded="false">${IC.buscar}</button>
      <button class="icono-btn" type="button" data-abrir-carrito aria-label="Ver tu pedido" aria-controls="carrito">${IC.bolsa}<span class="contador" data-contador-carrito hidden>0</span></button>
    </div>
  </div>
  <nav class="nav" aria-label="Principal">${navEscritorio(activo)}</nav>
</header>

<div class="velo" id="velo" data-cerrar></div>
<nav class="cajon cajon--izq" id="cajon-menu" aria-label="Menú" aria-hidden="true">
  <div class="cajon__cabeza">${logo("logo--fila")}<button class="icono-btn" data-cerrar aria-label="Cerrar menú">${IC.cerrar}</button></div>
  <div class="cajon__cuerpo">${menuMovil(activo)}</div>
</nav>

<main id="principal">
${contenido}
</main>

<footer class="pie">
  <div class="contenedor">
  <div class="pie__marca">
    <a class="logo-enlace" href="/" aria-label="${esc(N.marca)}, inicio"><span class="logo logo--pie">${imgMarca("monograma.png", MARCA.monograma, "logo__mono")}${imgMarca("nombre.png", MARCA.nombre, "logo__nombre", esc(N.marca))}${MARCA.lema ? imgMarca("lema.png", MARCA.lema, "logo__lema", "Joyas en oro laminado 18k") : ""}</span></a>
    <div class="pie__redes">${redes}</div>
  </div>
  <div class="pie__pago"><h2 class="pie__titulo">Medios de pago</h2><p class="pagos"><img src="/img/pagos/nequi.webp" alt="Nequi" title="Nequi" width="30" height="30" loading="lazy"><img src="/img/pagos/daviplata.webp" alt="Daviplata" title="Daviplata" width="30" height="30" loading="lazy"></p></div>
  </div>
  <p class="pie__barra" data-pie-barra>© ${new Date().getFullYear()} ${esc(N.marca)} · Tienda virtual desde ${N.desde}</p>
</footer>

<a class="wa-flotante" href="${enlaceWA(`Hola ${N.marca}, vengo de la página web y quiero más información.`)}" target="_blank" rel="noopener" aria-label="Escríbenos por WhatsApp">${IC.wa}</a>

<aside class="cajon cajon--der carrito" id="carrito" aria-label="Tu pedido" aria-hidden="true">
  <div class="cajon__cabeza"><h2 class="cajon__titulo">Tu pedido</h2><button class="icono-btn" data-cerrar aria-label="Cerrar">${IC.cerrar}</button></div>
  <div class="carrito__desliza">
    <div class="carrito__items" id="carrito-items"></div>
    <div class="cajon__pie carrito__pie">
      ${bloqueCiudad("ciudad-carrito")}
      <div class="total"><span>Total</span><span id="carrito-total">$0</span></div>
      <button class="btn btn--oscuro btn--bloque" id="carrito-enviar">${IC.wa}Enviar pedido por WhatsApp</button>
      <p class="nota">Te confirmamos disponibilidad, pago y envío por WhatsApp.</p>
    </div>
  </div>
</aside>

<dialog class="dialogo" id="dialogo-ciudad">
  <form method="dialog">
    <span class="kicker">Antes de continuar</span>
    <h2 class="dialogo__titulo">¿A qué ciudad enviamos?</h2>
    ${bloqueCiudad("ciudad-dialogo")}
    <div class="dialogo__botones">
      <button class="btn btn--linea" value="cancelar">Cancelar</button>
      <button class="btn btn--oscuro" id="dialogo-ciudad-ok">Continuar</button>
    </div>
  </form>
</dialog>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
${productosPagina ? `<script type="application/json" id="productos-pagina">${jsonSeguro(productosPagina)}</script>` : ""}
<script src="/assets/config.js?v=${version}"></script>
<script src="/assets/app.js?v=${version}" defer></script>
</body>
</html>`;
}

// La misma tarjeta existe en src/app.js (función tarjeta): si cambias una, cambia la otra.
function tarjeta(p) {
  const url = `/producto/${p.slug}/`;
  return `<article class="tarjeta">
  <div class="tarjeta__foto">
    <a href="${url}" tabindex="-1" aria-hidden="true"><img src="/${esc(p.miniatura)}" alt="" loading="lazy" decoding="async" width="600" height="750"></a>
    ${p.disponible ? `<button type="button" class="tarjeta__agregar" data-agregar="${esc(p.id)}" aria-label="Agregar ${esc(p.nombre)} al pedido" title="Agregar al pedido">${IC.bolsaMas}</button>` : `<span class="agotado">Agotado</span>`}
  </div>
  <h3 class="tarjeta__nombre"><a href="${url}">${esc(p.nombre)}</a></h3>
  <p class="tarjeta__ref">Ref. ${esc(p.referencia)}</p>
  <p class="tarjeta__precio">${cop(p.precio_venta)}</p>
</article>`;
}

function escribir(rutaPagina, html) {
  const archivo = rutaPagina === "/404" ? path.join(DIST, "404.html") : path.join(DIST, rutaPagina, "index.html");
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(archivo, html);
}

// Categorías en círculo: cada una lleva a su propia página.
const circulosCategorias = (tipo, clase = "", lista = CATEGORIAS[tipo]) => `<div class="circulos${clase ? " " + clase : ""}">${lista.map((c) => `
    <a class="circulo" href="${c.ruta}">
      <span class="circulo__img"><img src="/${esc(c.foto)}" alt="" loading="lazy" decoding="async" width="600" height="750"></span>
      <span class="circulo__nombre">${esc(c.nombre)}</span>
    </a>`).join("")}</div>`;
const grupoCategorias = (tipo) => `<div class="cat-grupo">
  <div class="cat-grupo__cabeza"><h3 class="cat-grupo__titulo">${COL[tipo].nombre}<small>${esc(COL[tipo].entrega)}</small></h3><a class="enlace-flecha" href="${COL[tipo].ruta}">Ver todo ${IC.flecha}</a></div>
  ${circulosCategorias(tipo)}
</div>`;

// Encabezado compacto de página (sin banner grande: los productos aparecen enseguida)
const cabezaPagina = ({ titulo, sub = "", icono = "" }) => `
  <h1 class="titulo-lineas">${esc(titulo)}</h1>
  ${sub ? `<p class="cabeza__sub">${icono}${sub}</p>` : ""}`;

// ================= INICIO =================
// Categorías de Joyas que se muestran en el inicio (ajustes.json → portada.categorias_joyas)
const catsJoyasInicio = (ajustes.portada?.categorias_joyas || [])
  .map((nombre) => CATEGORIAS.encargo.find((c) => c.nombre === nombre))
  .filter(Boolean);
// En el inicio van todas en una sola fila, mezcladas: un tejido, una joya, un tejido…
const catsInicio = [];
for (let i = 0; i < Math.max(CATEGORIAS.propio.length, catsJoyasInicio.length); i++) {
  if (CATEGORIAS.propio[i]) catsInicio.push(CATEGORIAS.propio[i]);
  if (catsJoyasInicio[i]) catsInicio.push(catsJoyasInicio[i]);
}
const TAM_CARRUSEL = "(min-width: 1000px) 280px, (min-width: 640px) 38vw, 62vw";
const TAM_CATS = "(min-width: 900px) 180px, 31vw";
// Dibujo de un balín cortado por la mitad: el metal base por dentro y la capa de oro por fuera
const DIBUJO_LAMINADO = `<figure class="laminado__dibujo">
        <svg viewBox="10 4 290 112" role="img" aria-label="Corte de un balín: por dentro el metal base, por fuera la capa de oro de 18k">
          <defs><linearGradient id="oro-lam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8f6f2a"/><stop offset=".35" stop-color="#e6cf92"/><stop offset=".6" stop-color="#b8923f"/><stop offset="1" stop-color="#8f6f2a"/></linearGradient>
          <radialGradient id="base-lam" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#f3ebdd"/><stop offset="1" stop-color="#d9ccb6"/></radialGradient></defs>
          <circle cx="62" cy="60" r="52" fill="url(#oro-lam)"/><circle cx="62" cy="60" r="46" fill="url(#base-lam)"/>
          <g fill="none" stroke="#a68636"><path d="M104 34H150"/><path d="M74 80H150"/></g>
          <g fill="#a68636"><circle cx="104" cy="34" r="2.6"/><circle cx="74" cy="80" r="2.6"/></g>
          <g fill="#1c1813" font-size="13" font-weight="500"><text x="158" y="38.5">Capa de oro 18k</text><text x="158" y="84.5">Metal base</text></g><text x="158" y="106" font-size="10" fill="#4a4238">Dibujo sin escala</text>
        </svg>
      </figure>`;
escribir("/", layout({
  titulo: "Inicio",
  ruta: "/",
  descripcion: `Tejidos y joyas en oro laminado 18k. ${ENVIO_GRATIS}. Pide fácil por WhatsApp.`,
  extraHead: `${joyasCarrusel[0] ? `<link rel="preload" as="image" href="/${esc(joyasCarrusel[0].miniatura)}" imagesrcset="/${esc(joyasCarrusel[0].miniatura)} 600w, /${esc(joyasCarrusel[0].imagenes[0])} 1000w" imagesizes="${TAM_CARRUSEL}">` : ""}${NAVIDAD ? `
<script src="/assets/navidad.js?v=${version}" defer></script>` : ""}
<script type="application/ld+json">${jsonSeguro({
    "@context": "https://schema.org", "@type": "JewelryStore", name: N.marca, foundingDate: String(N.desde), url: URL, image: URL + OG_SITIO.src, logo: `${URL}/apple-touch-icon.png`,
    telephone: "+" + N.whatsapp, areaServed: N.ciudades_envio_gratis,
    address: { "@type": "PostalAddress", addressLocality: "Granada", addressRegion: "Meta", addressCountry: "CO" },
    sameAs: [N.instagram, N.tiktok, N.facebook].filter(Boolean),
  })}</script>`,
  contenido: `${NAVIDAD ? `
<section class="saludo" data-saludo aria-labelledby="t-saludo">
  <div class="saludo__texto"><h2 id="t-saludo">Feliz Navidad</h2><p data-enero="Regala nuestros tejidos de entrega inmediata.">Este diciembre, regala nuestros tejidos de entrega inmediata.</p><a href="${COL.propio.ruta}">Ver tejidos</a></div>
</section>` : ""}
<section class="carrusel" aria-roledescription="carrusel" aria-label="Joyas hechas a mano" data-carrusel data-carrusel-auto>
  <h1 class="oculto">${esc(N.marca)} · Joyas en oro laminado 18k tejidas a mano</h1>
  <div class="carrusel__marco">
  <div class="carrusel__pista" data-carrusel-pista tabindex="0" aria-label="Desliza para ver más joyas">${joyasCarrusel.map((p, i) => `
    <a class="carrusel__item" href="/producto/${p.slug}/" aria-label="${esc(p.nombre)}">
      <img src="/${esc(p.miniatura)}" srcset="/${esc(p.miniatura)} 600w, /${esc(p.imagenes[0])} 1000w" sizes="${TAM_CARRUSEL}" alt="${esc(p.nombre)}" width="600" height="750"${i < 4 ? (i ? "" : ' fetchpriority="high"') : ' loading="lazy"'} decoding="async">
    </a>`).join("")}
  </div>
  <button type="button" class="carrusel__flecha carrusel__flecha--ant" data-carrusel-ant aria-label="Joyas anteriores">${IC.izq}</button>
  <button type="button" class="carrusel__flecha carrusel__flecha--sig" data-carrusel-sig aria-label="Más joyas">${IC.der}</button>
  </div>
</section>

<section class="seccion seccion--inicio" aria-labelledby="t-categorias">
  <div class="contenedor">
    <h2 class="titulo-lineas titulo-lineas--izq" id="t-categorias">Categorías destacadas</h2>
    <div class="cats-grilla">${catsInicio.map((c) => `
      <a class="cat-tarjeta" href="${c.ruta}">
        <span class="cat-tarjeta__img"><img src="/${esc(c.foto)}" sizes="${TAM_CATS}" alt="" loading="lazy" decoding="async" width="600" height="750"></span>
        <span class="cat-tarjeta__nombre">${esc(c.nombre)}</span>
      </a>`).join("")}
    </div>
    <p class="cat-inicio__enlaces"><a class="enlace-flecha" href="${COL.propio.ruta}">Ver tejidos ${IC.flecha}</a>${catsJoyasInicio.length ? `<a class="enlace-flecha" href="${COL.encargo.ruta}">Ver joyas ${IC.flecha}</a>` : ""}</p>
  </div>
</section>

<section class="seccion seccion--pegada">
  <div class="contenedor"><div class="banda banda--crema">
    <span class="kicker kicker--centro">Personaliza</span>
    <h2>Arma tu pulsera</h2>
    <p>Elige los balines, los herrajes y el color de hilo que prefieras. Te la tejemos a tu medida.</p>
    <div class="banda__acciones">
      <a class="btn btn--oscuro" href="/arma-tu-pulsera/">Ver opciones</a>
    </div>
  </div></div>
</section>

<section class="seccion seccion--laminado" aria-labelledby="t-laminado">
  <div class="contenedor laminado">
    <div class="laminado__texto">
      <h2 class="titulo-lineas titulo-lineas--izq" id="t-laminado">¿Qué es el oro laminado 18k?</h2>
      <p>Es una joya hecha en un metal base y recubierta con una capa de oro de 18 quilates. Tiene el color y el brillo del oro, a un precio mucho más accesible que el oro macizo.</p>
      ${DIBUJO_LAMINADO}
    </div>
    <ul class="laminado__puntos">
      <li>${IC.destello}<div><h3>Oro de 18 quilates</h3><p>El recubrimiento es de oro 18k: 18 de cada 24 partes son oro puro, el 75 %.</p></div></li>
      <li>${IC.escudo}<div><h3>Con garantía</h3><p>De 2 a 5 años por cambio de tono, según la pieza.</p></div></li>
      <li>${IC.mano}<div><h3>Fácil de cuidar</h3><p>Evita perfumes, cremas y agua de piscina o de mar, y límpiala con un paño suave.</p></div></li>
      <li class="laminado__enlace"><a class="enlace-flecha" href="/envios-y-garantia/">Ver garantía y cuidados ${IC.flecha}</a></li>
    </ul>
  </div>
</section>${NAVIDAD ? `\n<div class="nav-regalos" data-regalos aria-hidden="true"></div>` : ""}`,
}));

// ================= COLECCIONES Y CATEGORÍAS =================
const RANGOS = [
  ["", "Precio"], ["0-50000", "Hasta $50.000"], ["50000-100000", "$50.000 – $100.000"],
  ["100000-200000", "$100.000 – $200.000"], ["200000-500000", "$200.000 – $500.000"], ["500000-", "Más de $500.000"],
];
const POR_PAGINA = 30; // múltiplo de 2, 3 y 5 (columnas de la cuadrícula)

function paginaListado(tipo, cat = null) {
  const c = COL[tipo];
  const lista = ordenBase(deTipo(tipo).filter((p) => !cat || p.categoria === cat.nombre));
  const rutaPagina = cat ? cat.ruta : c.ruta;
  escribir(rutaPagina, layout({
    titulo: cat ? `${cat.nombre} · ${c.nombre}` : c.lema,
    ruta: rutaPagina,
    activo: c.ruta,
    descripcion: cat
      ? `${cat.nombre} en oro laminado 18k · ${c.nombre}. ${c.entrega}. ${ENVIO_GRATIS}. Pide por WhatsApp.`
      : `${c.descripcion} ${c.entrega}. ${ENVIO_GRATIS}.`,
    productosPagina: lista.slice(0, POR_PAGINA),
    contenido: `
<div class="contenedor listado" id="listado" data-tipo="${tipo}" data-cat="${esc(cat?.nombre || "")}">
  ${cabezaPagina({ titulo: cat ? cat.nombre : c.nombre })}
  <nav class="chips" aria-label="Categorías de ${c.nombre}">
    <a class="chip" href="${c.ruta}"${cat ? "" : ' aria-current="page"'}>Todas</a>
    ${CATEGORIAS[tipo].map((k) => `<a class="chip" href="${k.ruta}"${cat && k.nombre === cat.nombre ? ' aria-current="page"' : ""}>${esc(k.nombre)}</a>`).join("")}
  </nav>
  <div class="barra">
    <label class="selector"><span data-texto aria-hidden="true">Precio</span>${IC.abajo}<select id="f-precio" aria-label="Rango de precio">${RANGOS.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
    <button class="enlace-suave" id="f-limpiar" type="button" hidden>Limpiar</button>
    <label class="selector selector--der"><span data-texto aria-hidden="true">Ordenar: destacados</span>${IC.abajo}<select id="f-orden" aria-label="Ordenar">
      <option value="">Ordenar: destacados</option><option value="menor">Menor precio</option><option value="mayor">Mayor precio</option><option value="nombre">Nombre (A–Z)</option>
    </select></label>
  </div>
  <div class="grilla" id="grilla">${lista.slice(0, POR_PAGINA).map(tarjeta).join("")}</div>
  <div class="ver-mas"><button class="btn btn--linea" id="ver-mas" type="button"${lista.length > POR_PAGINA ? "" : " hidden"}>Ver más joyas</button></div>
</div>`,
  }));
}
for (const tipo of Object.keys(COL)) {
  paginaListado(tipo);
  for (const cat of CATEGORIAS[tipo]) paginaListado(tipo, cat);
}

// ================= BUSCAR (en las dos colecciones) =================
escribir("/catalogo", layout({
  titulo: "Buscar joyas",
  ruta: "/catalogo/",
  activo: "",
  descripcion: `Busca en el catálogo de ${N.marca}: tejidos y joyas en oro laminado 18k, por nombre o referencia.`,
  contenido: `
<div class="contenedor buscar-pagina" id="buscador-global">
  ${cabezaPagina({ titulo: "Buscar joyas" })}
  <form class="buscador-grande" action="/catalogo/" method="get" role="search">
    <input id="q" class="campo" name="q" type="search" placeholder="Nombre o referencia: cadena, San Benito, 5121126…" autocomplete="off" aria-label="Buscar joyas" enterkeyhint="search">
    <button class="icono-btn" type="submit" aria-label="Buscar">${IC.buscar}</button>
  </form>
  <p class="buscar-pagina__info" id="buscar-info" hidden></p>
  <div id="sin-busqueda">${grupoCategorias("propio")}${grupoCategorias("encargo")}</div>
  ${["propio", "encargo"].map((tipo) => `<section class="grupo" data-grupo="${tipo}" hidden>
    <h2 class="grupo__titulo">${COL[tipo].nombre}<small>${esc(COL[tipo].entrega)}</small></h2>
    <div class="grilla" data-grilla></div>
  </section>`).join("")}
</div>`,
}));

// ================= GUÍA DE TALLAS Y NOTA POR JOYA =================
// Tablas copiadas tal cual de la página 62 del catálogo (talla de pulsera en cm, talla de anillo en mm).
const TALLAS = [["XS", "12 cm"], ["S", "14 cm"], ["M", "16 cm"], ["L", "18 cm"], ["XL", "20 cm"]];
const TALLAS_ANILLO = [["3", "45"], ["3/5", "46"], ["4", "47"], ["4/5", "48"], ["5", "49"], ["5/5", "50,5"], ["6", "52"], ["6/5", "53"], ["7", "54"],
  ["7/5", "55,5"], ["8", "57"], ["8/5", "58,5"], ["9", "60"], ["9/5", "61"], ["10", "62"], ["10/5", "63,5"], ["11", "65"], ["11/5", "66"]];
// Qué tabla se ofrece en cada categoría de los tejidos, y el ejemplo que se ve en la nota de cada joya
const GUIA_POR_CATEGORIA = { Pulseras: ["pulsera"], Sets: ["pulsera"], Anillos: ["anillo"] };
const PISTA_NOTA = { Anillos: "Ej: talla 7, hilo negro, balín de 4 mm", Pulseras: "Ej: talla M, hilo rojo, balines de 6 mm", Sets: "Ej: talla M, hilo negro" };
const guiaDe = (p) => (p.tipo === "propio" && GUIA_POR_CATEGORIA[p.categoria]) || [];
const pistaNota = (p) => (p.tipo === "propio" && PISTA_NOTA[p.categoria]) || "Ej: color, largo o cualquier detalle que quieras";
const tablaTallas = (filas, [c1, c2]) => `<table class="tabla-tallas"><thead><tr><th scope="col">${c1}</th><th scope="col">${c2}</th></tr></thead><tbody>${filas.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>`;
const botonGuia = `<button type="button" class="enlace-guia" data-abrir-guia aria-haspopup="dialog">¿Cuál es mi talla?</button>`;
function guiaTallas(tipos) {
  if (!tipos.length) return "";
  const mitad = Math.ceil(TALLAS_ANILLO.length / 2);
  return `
<dialog class="dialogo dialogo--guia" id="guia-tallas" aria-labelledby="guia-tallas-titulo">
  <form method="dialog" class="dialogo__cerrar-form"><button class="dialogo__cerrar" aria-label="Cerrar guía de tallas">${IC.cerrar}</button></form>
  <h2 class="dialogo__titulo" id="guia-tallas-titulo" tabindex="-1" autofocus>Guía de tallas</h2>
  ${tipos.includes("pulsera") ? `<h3 class="guia__sub">Pulseras</h3>
  <p class="guia__texto">Mide el contorno de tu muñeca con una cinta métrica o una tira de papel y elige la talla más cercana.</p>
  ${tablaTallas(TALLAS, ["Talla", "Medida"])}` : ""}
  ${tipos.includes("anillo") ? `<h3 class="guia__sub">Anillos</h3>
  <p class="guia__texto">Mide el contorno de tu dedo con una tira de papel y busca la medida en milímetros.</p>
  <div class="guia__dos">${tablaTallas(TALLAS_ANILLO.slice(0, mitad), ["Talla", "mm"])}${tablaTallas(TALLAS_ANILLO.slice(mitad), ["Talla", "mm"])}</div>` : ""}
  <p class="guia__texto guia__texto--pie">¿No sabes tu talla? Escríbenos por WhatsApp y te ayudamos.</p>
</dialog>`;
}

// ================= FICHAS DE PRODUCTO =================
for (const p of productos) {
  const c = COL[p.tipo];
  const cat = categoriaDe(p);
  const esPropio = p.tipo === "propio";
  const relacionados = [
    ...deTipo(p.tipo).filter((x) => x.id !== p.id && x.categoria === p.categoria && x.disponible),
    ...deTipo(p.tipo).filter((x) => x.id !== p.id && x.categoria !== p.categoria && x.disponible),
  ].slice(0, 4);
  const descripcionLD = p.descripcion || (esPropio ? `${p.nombre} tejida a mano por ${N.marca}.` : `${p.nombre} en oro laminado 18k.`);
  const metaDesc = recortar(`${p.nombre} (Ref. ${p.referencia}) · ${cop(p.precio_venta)}. ${c.sello}. ${ENVIO_GRATIS}. Pide por WhatsApp.`, 160);
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.nombre, sku: p.referencia, category: p.categoria,
    image: p.imagenes.map((i) => `${URL}/${i}`), description: descripcionLD, brand: { "@type": "Brand", name: N.marca },
    ...(p.precio_venta != null && {
      offers: { "@type": "Offer", priceCurrency: "COP", price: p.precio_venta, url: `${URL}/producto/${p.slug}/`,
        availability: p.disponible ? (esPropio ? "https://schema.org/InStock" : "https://schema.org/PreOrder") : "https://schema.org/OutOfStock" },
    }),
  };
  const varias = p.imagenes.length > 1;
  const guia = guiaDe(p);
  escribir(`/producto/${p.slug}`, layout({
    titulo: `${p.nombre} · Ref. ${p.referencia}`,
    ruta: `/producto/${p.slug}/`,
    activo: c.ruta,
    descripcion: metaDesc,
    imagen: ogProducto.get(p.id),
    tipoOG: "product",
    productosPagina: relacionados,
    extraHead: `${p.precio_venta == null ? "" : `<meta property="product:price:amount" content="${p.precio_venta}">\n<meta property="product:price:currency" content="COP">\n`}<script type="application/ld+json">${jsonSeguro(ld)}</script>`,
    contenido: `
<div class="contenedor">
  <div class="ficha-nav">
    <a class="volver" href="${cat.ruta}" data-volver>${IC.izq}<span>Volver</span></a>
  </div>
  <div class="producto">
    <div class="galeria${varias ? " galeria--varias" : ""}">
      <div class="galeria__principal">
        <img id="foto-principal" src="/${esc(p.imagenes[0])}" alt="${esc(p.nombre)}" width="1000" height="1250" fetchpriority="high">
        ${p.disponible ? "" : `<span class="agotado">Agotado</span>`}
      </div>
      ${varias ? `<div class="galeria__miniaturas">${p.imagenes.map((img, i) => `<button type="button" data-src="/${esc(img)}" aria-current="${i === 0}" aria-label="Ver foto ${i + 1}"><img src="/${esc(img)}" alt="" loading="lazy" width="1000" height="1250"></button>`).join("")}</div>` : ""}
    </div>
    <div class="producto__info">
      <a class="producto__cat" href="${cat.ruta}">${esc(p.categoria)} · ${c.nombre}</a>
      <h1>${esc(p.nombre)}</h1>
      <p class="producto__ref">Ref. ${esc(p.referencia)}</p>
      <p class="producto__precio">${cop(p.precio_venta)}</p>
      <p class="entrega entrega--${p.tipo}">${esPropio ? IC.mano : IC.reloj}<span>${esc(c.sello)}</span></p>
      <p class="aviso-foto">${IC.foto}<span>Las fotos son de referencia. Confirmamos disponibilidad por WhatsApp.</span></p>
      <div class="compra">
        <div class="compra__fila">
          <span class="etiqueta-campo">Cantidad</span>
          <div class="cantidad"><button type="button" id="menos" aria-label="Menos">−</button><span id="cantidad" aria-live="polite">1</span><button type="button" id="mas" aria-label="Más">+</button></div>
        </div>
        <div class="nota-joya">
          <div class="campo-cab"><label class="etiqueta-campo" for="nota-joya">Nota para esta joya <span class="opcional">(opcional)</span></label>${guia.length ? botonGuia : ""}</div>
          <textarea id="nota-joya" class="campo campo--nota" rows="2" maxlength="300" placeholder="${esc(pistaNota(p))}"></textarea>
        </div>
        ${bloqueCiudad("ciudad-ficha")}
        <button class="btn btn--oscuro btn--bloque" id="pedir-wa" type="button">${IC.wa}${p.disponible ? "Pedir por WhatsApp" : "Preguntar disponibilidad"}</button>
        <button class="btn btn--linea btn--bloque" id="agregar-carrito" type="button">${IC.bolsaMas}Agregar al pedido</button>
      </div>
      <div class="acordeon">
        ${p.descripcion ? `<details open><summary>Descripción</summary><div class="acordeon__contenido"><p class="producto__desc">${esc(p.descripcion)}</p></div></details>` : ""}
        <details><summary>Envío y pago</summary><div class="acordeon__contenido"><p>${esc(ENVIO_GRATIS)}. Para otras ciudades coordinamos el envío contigo por WhatsApp. ${esPropio ? `Tejida a mano por ${esc(N.marca)}. ${esc(N.tiempo_envio)}` : `Tiempo de entrega de ${esc(N.entrega_encargo_dias)}; te confirmamos la fecha por WhatsApp.`} Pagas por Nequi o Daviplata.</p></div></details>
        <details><summary>Garantía y cuidado</summary><div class="acordeon__contenido"><p>Evita el contacto con perfumes, cremas, agua de piscina o de mar. Límpiala con un paño suave y guárdala por separado. <a href="/envios-y-garantia/">Ver garantía y cuidados</a>.</p></div></details>
      </div>
    </div>
  </div>
  ${relacionados.length ? `<section class="relacionados"><h2 class="titulo-lineas titulo-lineas--chico">Más de ${esc(c.nombre.toLowerCase())}</h2><div class="fila">${relacionados.map(tarjeta).join("")}</div></section>` : ""}
</div>
${guiaTallas(guia)}
<script type="application/json" id="producto-datos">${jsonSeguro(p)}</script>`,
  }));
}

// ================= CÓMO COMPRAR =================
const paginaSimple = (titulo, texto, cuerpo) => `
<div class="contenedor cabeza">${cabezaPagina({ titulo, sub: texto })}</div>
${cuerpo}`;

escribir("/como-comprar", layout({
  titulo: "Cómo comprar",
  ruta: "/como-comprar/",
  descripcion: `Así compras en ${N.marca}: elige tus joyas, indica tu ciudad y envíanos el pedido por WhatsApp. Pago por Nequi o Daviplata.`,
  contenido: paginaSimple("Cómo comprar", "Tu pedido llega por WhatsApp con todos los datos. Nosotras te confirmamos todo personalmente.", `
<section class="seccion seccion--corta">
  <div class="contenedor">
    <ol class="pasos">
      <li><h2>Elige tus joyas</h2><p>Explora <a href="${COL.propio.ruta}">${COL.propio.nombre}</a> y <a href="${COL.encargo.ruta}">${COL.encargo.nombre}</a>. Puedes pedir una sola joya o agregar varias a tu pedido.</p></li>
      <li><h2>Indica tu ciudad</h2><p>El envío es gratis ${esc(N.zona_envio_gratis)}. Para otras ciudades lo coordinamos contigo.</p></li>
      <li><h2>Envíanos el pedido</h2><p>El mensaje de WhatsApp se escribe solo, con el nombre, la referencia y el precio de cada joya.</p></li>
      <li><h2>Confirma y paga</h2><p>Te confirmamos disponibilidad y te enviamos los datos de pago (Nequi o Daviplata). Luego nos envías tus datos de contacto.</p></li>
      <li><h2>Recibe tu joya</h2><p>Tejidos: ${esc(N.tiempo_envio.toLowerCase())} Joyas: tiempo de entrega de ${esc(N.entrega_encargo_dias)}.</p></li>
    </ol>
  </div>
</section>
<section class="seccion seccion--crema" id="arma-tu-pulsera">
  <div class="contenedor banda">
    <span class="kicker kicker--centro">Personaliza</span>
    <h2>Arma tu pulsera</h2>
    <p>Mira los balines, herrajes, hilos y tallas disponibles, elige cómo la quieres y envíanos todo por WhatsApp en un solo mensaje.</p>
    <div class="banda__acciones"><a class="btn btn--oscuro" href="/arma-tu-pulsera/">Arma tu pulsera</a></div>
  </div>
</section>`),
}));

// ================= ARMA TU PULSERA =================
// La foto de cada hilo, balín, neopreno y herraje en recuadros que se marcan + un formulario que arma el mensaje de WhatsApp con todo lo que pide el cliente.
// Cada opción es una fila que se despliega (una a la vez) y muestra a la derecha lo que la persona eligió.
const filaArma = (id, nombre, vacio, contenido, { fotos = [], abierta = false } = {}) => `
        <details class="arma-fila" data-arma-fila="${id}"${abierta ? " open" : ""}>
          <summary><span class="arma-fila__nombre">${nombre}</span><span class="arma-fila__valor" data-vacio="${vacio}">${vacio}</span>${fotos.length ? `<span class="arma-fila__fotos" aria-hidden="true">${fotos.map((f) => `<img src="${f}" alt="" width="32" height="32">`).join("")}</span>` : ""}${IC.abajo}</summary>
          <div class="arma-fila__campo">${contenido}</div>
        </details>`;
// Listas para elegir (data/ajustes.json → arma_tu_pulsera.listas). Cada lista tiene grupos, que salen como pestañas, y se pueden marcar varias opciones.
// - Grupo ["Negro", "Rojo"]: al mensaje va "Chino 1.0 mm negro y rojo".
// - Grupo { "Guadalupe": 35000 }: al mensaje va el nombre completo con su precio.
const coloresArma = ajustes.arma_tu_pulsera?.colores || {};
const inicialArma = (t, mayuscula) => (mayuscula ? t.charAt(0).toUpperCase() : t.charAt(0).toLowerCase()) + t.slice(1);
const pestanaArma = (grupo) => { const m = grupo.match(/^(.+?) ([\d.,]+ mm)$/); return m ? `${esc(m[1])}<small>${esc(m[2])}</small>` : esc(grupo); };
// La foto de cada opción es public/img/opciones/<lista>-<grupo>-<opción>.webp (scripts/extraer-opciones.mjs las saca del catálogo).
const fotoArma = (...partes) => { const f = `img/opciones/${slug(partes.join(" "))}.webp`; return fs.existsSync(path.join(DIST, f)) ? f : null; };
// Tres fotos pequeñas por fila, que adelantan lo que hay adentro cuando está cerrada.
const MINIS_ARMA = {
  Hilo: ["Chino 1.0 mm Celeste", "Chino 0.8 mm Rosado", "Chino 1.0 mm Rojo"],
  Balines: ["Lisos 6 mm", "Fusco 6 mm", "Diamantados 8 mm"],
  Neoprenos: ["Liso 8 mm Azul oscuro", "Liso 8 mm Rojo", "Rayado 8 mm Amarillo"],
  Herraje: ["Van Cleef Van Cleef verde pequeño", "Santos San Miguel", "Otros Colombia (Goldfield)"],
};
function listaArma(id, nombre, grupos, abierta = false) {
  const entradas = Object.entries(grupos || {}).filter(([, ops]) => (Array.isArray(ops) ? ops : Object.keys(ops)).length);
  if (!entradas.length) return "";
  const fotos = (MINIS_ARMA[nombre] || []).map((o) => fotoArma(nombre, o)).filter(Boolean).map((f) => "/" + f);
  const pestanas = entradas.length > 1 ? `
            <div class="arma-pestanas">${entradas.map(([g], i) => `<button type="button" aria-pressed="${i === 0}" data-arma-pestana="${i}">${pestanaArma(g)}</button>`).join("")}</div>` : "";
  return filaArma(id, nombre, "Elegir", `${pestanas}
            ${entradas.map(([g, ops], i) => {
    const conPrecio = !Array.isArray(ops);
    const cuadros = (conPrecio ? Object.entries(ops) : ops.map((o) => [o, null])).map(([o, precio]) => {
      const visible = conPrecio && o.startsWith(g + " ") ? inicialArma(o.slice(g.length + 1), true) : o;
      const foto = fotoArma(nombre, g, o);
      const muestra = foto ? `<img src="/${foto}" alt="" width="${conPrecio ? 88 : 64}" height="64" loading="lazy">` : `<i${coloresArma[o] ? ` style="background:${esc(coloresArma[o])}"` : ""}></i>`;
      return `<label><input type="checkbox" name="${id}" value="${esc(conPrecio ? o : inicialArma(o, false))}"${precio ? ` data-precio="${cop(precio)}"` : ""}><span>${muestra}<b>${esc(visible)}</b>${precio ? `<small>${cop(precio)}</small>` : ""}</span></label>`;
    }).join("");
    return `<div class="arma-cuadros${conPrecio ? " arma-cuadros--precio" : ""}" role="group" aria-label="${esc(g)}" data-arma-grupo="${conPrecio ? "" : esc(g)}"${i ? " hidden" : ""}>${cuadros}</div>`;
  }).join("")}`, { fotos, abierta });
}
const listasArma = ajustes.arma_tu_pulsera?.listas || {};
escribir("/arma-tu-pulsera", layout({
  titulo: "Arma tu pulsera",
  ruta: "/arma-tu-pulsera/",
  descripcion: `Arma tu pulsera tejida en oro laminado 18k: elige balines, herrajes, hilo y talla, y envíanos tu pedido por WhatsApp. ${ENVIO_GRATIS}.`,
  contenido: `
<div class="contenedor arma-pagina">
  <h1 class="titulo-lineas titulo-lineas--izq">Arma tu pulsera</h1>
  <p class="arma-pagina__intro">Toca las fotos de lo que quieres para tu pulsera y envíanos todo por WhatsApp en un solo mensaje. Te respondemos con el precio y el tiempo de entrega.</p>
  <form class="arma-form" id="tu-pulsera" data-arma novalidate>
    <div class="arma-bloque" data-arma-bloque>
      <div class="arma-form__cabeza"><h2 class="arma-form__titulo">Materiales</h2><p class="nota">Puedes marcar varias opciones.</p></div>
      <div class="arma-filas">${listaArma("arma-hilo", "Hilo", listasArma.Hilo, true)}${listaArma("arma-balines", "Balines", listasArma.Balines)}${listaArma("arma-neoprenos", "Neoprenos", listasArma.Neoprenos)}${listaArma("arma-herraje", "Herraje", listasArma.Herraje)}
      </div>
    </div>
    <div class="arma-bloque arma-bloque--cierre" data-arma-bloque>
      <h2 class="arma-form__titulo">Tu pedido</h2>
      <div class="arma-filas">${filaArma("arma-talla", "Talla", "Elegir", `
            <div class="arma-tallas" role="radiogroup" aria-label="Talla">
              ${[...TALLAS, ["No sé mi talla", ""]].map(([t, cm]) => `<label><input type="radio" name="arma-talla" value="${cm ? `${t} (${cm})` : t}"><span>${t}${cm ? `<small>${cm}</small>` : ""}</span></label>`).join("")}
            </div>
            ${botonGuia}`)}${filaArma("arma-notas", "¿Algo más?", "Escribir",
    `<textarea id="arma-notas" class="campo campo--texto" name="arma-notas" rows="3" aria-label="¿Algo más?" placeholder="Cantidad de balines, si quieres un dije, si es para regalo…"></textarea>`)}${filaArma("arma-ciudad", "Ciudad de entrega", "Elegir", bloqueCiudad("arma-ciudad"))}
      </div>
      <p class="error" data-arma-error hidden>Cuéntanos al menos una cosa de tu pulsera para enviarla.</p>
      <button class="btn btn--oscuro btn--bloque" type="submit">${IC.wa}Enviar por WhatsApp</button>
      <p class="nota">Se abre WhatsApp con tu pedido ya escrito; solo tienes que enviarlo.</p>
    </div>
  </form>
</div>
${guiaTallas(["pulsera"])}`,
}));

// ================= ENVÍOS Y GARANTÍA =================
escribir("/envios-y-garantia", layout({
  titulo: "Envíos y garantía",
  ruta: "/envios-y-garantia/",
  descripcion: `${ENVIO_GRATIS}. Garantía y cuidados para que tus joyas en oro laminado 18k duren más.`,
  contenido: paginaSimple("Envíos y garantía", "Todo lo que necesitas saber para recibir y cuidar tus joyas.", `
<section class="seccion seccion--corta">
  <div class="contenedor tres-columnas">
    <div class="caja"><span class="icono-caja">${IC.camion}</span><h2>Envíos</h2>
      <ul class="lista-fina">
        <li><strong>Envíos gratis</strong> ${esc(N.zona_envio_gratis)}.</li>
        <li><strong>Otras ciudades:</strong> ${esc(N.mensaje_otras_ciudades.charAt(0).toLowerCase() + N.mensaje_otras_ciudades.slice(1))}.</li>
        <li><strong>${COL.propio.nombre}:</strong> ${esc(N.entrega_inmediata.toLowerCase())}. ${esc(N.tiempo_envio)}</li>
        <li><strong>${COL.encargo.nombre}:</strong> tiempo de entrega de ${esc(N.entrega_encargo_dias)}.</li>
      </ul>
    </div>
    <div class="caja"><span class="icono-caja">${IC.escudo}</span><h2>Garantía</h2>
      <p>Nuestros balines tienen garantía de 2 a 5 años por cambio de tono.</p>
      <p>En las joyas y los herrajes la garantía varía entre 2 y 5 años por cambio de tono, según la pieza. Pregúntanos por la de la joya que te interesa.</p>
      <p>Los herrajes de Colombia son de material Goldfield, así que su duración depende del cuidado que les des.</p>
    </div>
    <div class="caja"><span class="icono-caja">${IC.destello}</span><h2>Cuidado del oro laminado</h2>
      <ul class="lista-fina">
        <li><strong>Te obsequiamos un paño</strong> para la limpieza de tus joyas.</li>
        <li>Aplica perfumes, cremas y lociones antes de ponerte tus joyas.</li>
        <li>Quítatelas para bañarte, ir a la piscina o al mar y hacer ejercicio.</li>
        <li>Límpialas con el paño, siempre seco, después de usarlas.</li>
        <li>Guárdalas por separado, en una bolsita o un joyero.</li>
        <li>No uses químicos, cepillos ni polvos abrasivos.</li>
      </ul>
    </div>
  </div>
</section>`),
}));

// ================= CONTACTO =================
escribir("/contacto", layout({
  titulo: "Contacto",
  ruta: "/contacto/",
  descripcion: `Escríbenos por WhatsApp o síguenos en redes. ${N.marca}: joyería en oro laminado 18k en ${SEDE}.`,
  contenido: paginaSimple("Contacto", `Atendemos en ${esc(SEDE)} (Meta) y enviamos a toda Colombia.`, `
<section class="seccion seccion--corta">
  <div class="contenedor tres-columnas">
    <a class="caja caja--enlace" href="${enlaceWA(`Hola ${N.marca}, quiero hacer una consulta.`)}" target="_blank" rel="noopener"><span class="icono-caja">${IC.wa}</span><h2>WhatsApp</h2><p>${esc(telefonoVisible)}</p><span class="enlace-flecha">Escribir ${IC.flecha}</span></a>
    ${N.instagram ? `<a class="caja caja--enlace" href="${esc(N.instagram)}" target="_blank" rel="noopener"><span class="icono-caja">${IC.ig}</span><h2>Instagram</h2><p>${esc(N.instagram_usuario || "Síguenos")}</p><span class="enlace-flecha">Seguir ${IC.flecha}</span></a>` : ""}
    ${N.tiktok ? `<a class="caja caja--enlace" href="${esc(N.tiktok)}" target="_blank" rel="noopener"><span class="icono-caja">${IC.tt}</span><h2>TikTok</h2><p>${esc(N.tiktok_usuario || "Síguenos")}</p><span class="enlace-flecha">Seguir ${IC.flecha}</span></a>` : ""}
    ${N.facebook ? `<a class="caja caja--enlace" href="${esc(N.facebook)}" target="_blank" rel="noopener"><span class="icono-caja">${IC.fb}</span><h2>Facebook</h2><p>Síguenos</p><span class="enlace-flecha">Visitar ${IC.flecha}</span></a>` : ""}
    <div class="caja"><span class="icono-caja">${IC.pago}</span><h2>Pagos</h2><p>Nequi y Daviplata. Te enviamos los datos al confirmar tu pedido.</p></div>
  </div>
</section>`),
}));

// ================= 404, robots, sitemap =================
escribir("/404", layout({
  titulo: "Página no encontrada", ruta: "/404", descripcion: "Esta página no existe.",
  contenido: paginaSimple("Esta página no existe", "Puede que la joya ya no esté disponible.", `
<section class="seccion seccion--corta"><div class="contenedor centrado"><a class="btn btn--oscuro" href="${COL.propio.ruta}">${COL.propio.nombre}</a> <a class="btn btn--linea" href="${COL.encargo.ruta}">${COL.encargo.nombre}</a></div></section>`),
}));
// Reglas de caché para Cloudflare Pages (las mismas de netlify.toml)
fs.writeFileSync(path.join(DIST, "_headers"), [
  "/img/*", "  Cache-Control: public, max-age=2592000",
  "/assets/*", "  Cache-Control: public, max-age=31536000, immutable",
  "/data/*", "  Cache-Control: public, max-age=300", "",
].join("\n"));
fs.writeFileSync(path.join(DIST, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${URL}/sitemap.xml\n`);
const hoy = new Date().toISOString().slice(0, 10);
const urls = [
  "/", COL.propio.ruta, COL.encargo.ruta,
  ...Object.values(CATEGORIAS).flat().map((c) => c.ruta),
  "/catalogo/", "/arma-tu-pulsera/", "/como-comprar/", "/envios-y-garantia/", "/contacto/",
  ...productos.map((p) => `/producto/${p.slug}/`),
];
fs.writeFileSync(path.join(DIST, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${URL}${u}</loc><lastmod>${hoy}</lastmod></url>`).join("\n")}\n</urlset>\n`);

// Verificación final: ningún archivo publicado puede contener el costo ni datos del mayorista
// (los datos del mayorista que se buscan están en config/privado.json, que no se sube a GitHub)
const prohibidos = ["precio_base", "url_origen", ...(leerJSON(ruta("config", "privado.json"), {}).prohibidos_en_sitio || [])];
const revisar = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? revisar(path.join(dir, e.name)) : /\.(html|json|js|xml|txt)$/.test(e.name) ? [path.join(dir, e.name)] : []);
for (const f of revisar(DIST)) {
  const t = fs.readFileSync(f, "utf8");
  const malo = prohibidos.find((x) => t.includes(x));
  if (malo) { console.error(`✖ ${path.relative(DIST, f)} contiene "${malo}". No publiques.`); process.exit(1); }
}
const nCats = Object.values(CATEGORIAS).flat().length;
console.log(`✔ Sitio generado en dist/ · ${productos.length} productos (${deTipo("propio").length} tejidos, ${deTipo("encargo").length} joyas) · ${nCats} categorías · ${urls.length} páginas`);
