// Regla de precios de la colección "Joyas" (por encargo).
// precio_venta = (precio_mayorista × (1 + margen)) + envío, redondeado HACIA ARRIBA al múltiplo de `redondeo`.
// Los valores están en config/precios.json, que es PRIVADO (no se sube a GitHub). Para cambiarlos
// edita ese archivo; no hace falta tocar este.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const ARCHIVO_PRECIOS = path.join(RAIZ, "config", "precios.json");

export function leerConfigPrecios() {
  if (!fs.existsSync(ARCHIVO_PRECIOS)) throw new Error("Falta config/precios.json (margen, envio y redondeo).");
  const config = JSON.parse(fs.readFileSync(ARCHIVO_PRECIOS, "utf8"));
  for (const k of ["margen", "envio", "redondeo"]) {
    if (typeof config[k] !== "number" || config[k] < 0) throw new Error(`config/precios.json: "${k}" debe ser un número.`);
  }
  if (config.redondeo <= 0) throw new Error('config/precios.json: "redondeo" debe ser mayor que 0.');
  return config;
}

/**
 * Calcula el precio de venta al público a partir del costo del mayorista.
 * @param {number} precioMayorista costo en COP (entero)
 * @param {{margen:number, envio:number, redondeo:number}} config
 * @returns {number|null} precio en COP, o null si no hay costo válido
 */
export function calcularPrecioVenta(precioMayorista, config) {
  const costo = Number(precioMayorista);
  if (!Number.isFinite(costo) || costo <= 0) return null;
  const { margen, envio, redondeo } = config;
  // Se trabaja en centavos para evitar errores de coma flotante (p. ej. 0.1 + 0.2).
  const bruto = Math.round(costo * (1 + margen) * 100) + Math.round(envio * 100);
  const paso = Math.round(redondeo * 100);
  return (Math.ceil(bruto / paso) * paso) / 100;
}

/** Formato COP con punto de miles: 85000 → "$85.000" */
export function formatoCOP(valor) {
  if (valor == null) return "";
  return "$" + Math.round(valor).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
