// Une tejidos propios + productos del mayorista, aplica la regla de precios y los ajustes manuales.
// Uso: npm run precios
// Entrada: data/fuente/tejidos.json, data/fuente/mayorista.json, data/ajustes.json, config/precios.json
// Salida:  data/productos.json   (COMPLETO y PRIVADO: incluye precio_base y url_origen)
//          data/reporte.md       (lo que hay que revisar)
import { ruta, leerJSON, escribirJSON, slug } from "./util.mjs";
import { calcularPrecioVenta, leerConfigPrecios, formatoCOP } from "./precios.mjs";
import fs from "node:fs";

const configPrecios = leerConfigPrecios();
const tejidos = leerJSON(ruta("data", "fuente", "tejidos.json"), { productos: [] });
const mayorista = leerJSON(ruta("data", "fuente", "mayorista.json"), { productos: [] });
const ajustes = leerJSON(ruta("data", "ajustes.json"), {});
const CAMPOS_AJUSTABLES = ["nombre", "descripcion", "categoria", "disponible", "imagenes", "miniatura", "precio_base"];

// "TOPO ALARGAGO PERLA" → "Topo alargago perla"
function tipoOracion(t) {
  if (t !== t.toUpperCase()) return t; // ya tiene mayúsculas/minúsculas: se respeta
  const s = t.toLowerCase().replace(/\s+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const reporte = [];
const ocultos = new Set(ajustes.ocultar || []);
const categoriasOcultas = new Set(ajustes.ocultar_categorias || []); // "Colección · Categoría"
const destacados = ajustes.destacados || [];

const todos = [
  ...tejidos.productos.map((p) => ({ ...p, disponible: true, url_origen: `catálogo PDF, pág. ${p.pagina_catalogo}` })),
  ...mayorista.productos.map((p) => ({ ...p, nombre: tipoOracion(p.nombre) })),
];

const productos = [];
for (const original of todos) {
  const p = { ...original };
  const cambios = ajustes.productos?.[p.id] || {};
  for (const c of CAMPOS_AJUSTABLES) if (c in cambios) p[c] = cambios[c];
  if (cambios._nota) reporte.push(`- **${p.id}** ${p.nombre}: ${cambios._nota}`);

  p.precio_venta = p.tipo === "encargo" ? calcularPrecioVenta(p.precio_base, configPrecios) : p.precio_base;
  if (p.tipo === "encargo" && p.precio_base && !(p.precio_venta > p.precio_base)) {
    throw new Error(`Precio de venta inválido para ${p.id}`);
  }
  // Precio final puesto a mano en ajustes.json: reemplaza la regla. Solo avisa en el reporte si no deja ganancia.
  if (p.tipo === "encargo" && "precio_venta" in cambios) {
    const fijo = cambios.precio_venta;
    if (!Number.isInteger(fijo) || fijo <= 0) throw new Error(`ajustes.json: precio_venta inválido para ${p.id}`);
    p.precio_venta = fijo;
    if (p.precio_base && fijo <= p.precio_base) {
      reporte.push(`- **${p.id}** ${p.nombre}: precio fijo ${formatoCOP(fijo)}, igual o menor que el costo (${formatoCOP(p.precio_base)})`);
    }
  }
  // "a_consultar": true → se publica con "Precio a consultar" hasta que se le ponga precio_venta.
  const aConsultar = p.tipo === "encargo" && cambios.a_consultar === true && !("precio_venta" in cambios);
  if (aConsultar) p.precio_venta = null;
  // Si el mayorista no muestra precio, la disponibilidad sale de sus unidades en stock.
  if (!p.precio_base && (aConsultar || "precio_venta" in cambios) && !("disponible" in cambios)) {
    p.disponible = /en stock/i.test(p.stock_origen || "");
  }
  p.slug = `${p.id.toLowerCase()}-${slug(p.nombre).slice(0, 60)}`;
  p.destacado = destacados.includes(p.id);
  const catOculta = categoriasOcultas.has(`${p.tipo === "propio" ? "Tejidos" : "Joyas"} · ${p.categoria}`);
  p.visible = !ocultos.has(p.id) && !catOculta && Boolean(p.imagenes?.length) &&
    (p.precio_venta != null || aConsultar || (p.tipo === "encargo" && ajustes.mostrar_sin_precio));
  if (p.precio_venta == null && !aConsultar) p.disponible = false;

  productos.push({
    id: p.id,
    tipo: p.tipo,
    nombre: p.nombre,
    referencia: p.referencia,
    categoria: p.categoria,
    descripcion: p.descripcion || "",
    imagenes: p.imagenes || [],
    miniatura: p.miniatura || p.imagenes?.[0] || null,
    precio_base: p.precio_base ?? null,
    precio_venta: p.precio_venta ?? null,
    disponible: Boolean(p.disponible),
    visible: p.visible,
    destacado: p.destacado,
    slug: p.slug,
    url_origen: p.url_origen,
  });
}

// Ids repetidos (por ejemplo, dos productos del mayorista con la misma referencia)
const ids = new Map();
for (const p of productos) {
  if (ids.has(p.id)) {
    const n = (ids.get(p.id) || 1) + 1;
    ids.set(p.id, n);
    reporte.push(`- Referencia repetida ${p.id}: se renombró a ${p.id}-${n}`);
    p.id = `${p.id}-${n}`;
    p.slug = `${p.id.toLowerCase()}-${slug(p.nombre).slice(0, 60)}`;
  } else ids.set(p.id, 1);
}
for (const d of destacados) if (!productos.some((p) => p.id === d && p.visible)) reporte.push(`- Destacado ${d} no existe o no es visible`);

const sinPrecio = productos.filter((p) => p.tipo === "encargo" && p.precio_venta == null);
const visibles = productos.filter((p) => p.visible);

escribirJSON(ruta("data", "productos.json"), {
  generado: new Date().toISOString(),
  regla_precios: configPrecios,
  productos,
});

const md = [
  `# Reporte de datos · ${new Date().toLocaleString("es-CO")}`,
  "",
  `- Tejidos propios: ${productos.filter((p) => p.tipo === "propio").length}`,
  `- Por encargo con precio: ${productos.filter((p) => p.tipo === "encargo" && p.precio_venta != null).length}`,
  `- Por encargo SIN precio en la tienda del mayorista: ${sinPrecio.length} ${ajustes.mostrar_sin_precio ? "(se muestran como 'Precio a consultar')" : "(ocultos en el sitio)"}`,
  `- Visibles en el sitio: ${visibles.length}`,
  `- Regla: (costo × ${1 + configPrecios.margen}) + ${formatoCOP(configPrecios.envio)}, redondeo hacia arriba a ${formatoCOP(configPrecios.redondeo)}`,
  "",
  "## Para revisar",
  ...(reporte.length ? reporte : ["- Nada pendiente"]),
  "",
  "## Productos del mayorista sin precio público",
  "Necesito un CSV con `referencia, nombre, precio` (o el PDF del mayorista) para poder publicarlos.",
  "",
  ...sinPrecio.map((p) => `- ${p.referencia} · ${p.nombre} · ${p.url_origen}`),
  "",
].join("\n");
fs.writeFileSync(ruta("data", "reporte.md"), md, "utf8");

console.log(md.split("## Productos del mayorista")[0]);
console.log(`✔ data/productos.json (${productos.length} productos, ${visibles.length} visibles)`);
