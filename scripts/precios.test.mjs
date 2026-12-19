import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { calcularPrecioVenta, formatoCOP, leerConfigPrecios, ARCHIVO_PRECIOS } from "./precios.mjs";

// Valores de EJEMPLO. Los reales están en config/precios.json (privado).
const cfg = { margen: 0.4, envio: 8000, redondeo: 1000 };

test("aplica margen + envío", () => {
  assert.equal(calcularPrecioVenta(100000, cfg), 148000);
  assert.equal(calcularPrecioVenta(101000, cfg), 150000); // 141.400 + 8.000 = 149.400 → 150.000
});

test("redondea hacia arriba al múltiplo de 1.000", () => {
  assert.equal(calcularPrecioVenta(57000, cfg), 88000); // 79.800 + 8.000 = 87.800 → 88.000
  assert.equal(calcularPrecioVenta(1, cfg), 9000); // 8.001,4 → 9.000
});

test("configurable", () => {
  assert.equal(calcularPrecioVenta(100000, { margen: 0.3, envio: 0, redondeo: 1000 }), 130000);
  assert.equal(calcularPrecioVenta(100000, { margen: 0.2, envio: 12000, redondeo: 5000 }), 135000);
});

test("sin precio → null", () => {
  assert.equal(calcularPrecioVenta(null, cfg), null);
  assert.equal(calcularPrecioVenta(0, cfg), null);
  assert.equal(calcularPrecioVenta("abc", cfg), null);
});

test("formato COP", () => {
  assert.equal(formatoCOP(85000), "$85.000");
  assert.equal(formatoCOP(1250000), "$1.250.000");
  assert.equal(formatoCOP(500), "$500");
});

test("config/precios.json es válido (solo en tu computador)", { skip: !fs.existsSync(ARCHIVO_PRECIOS) && "no existe config/precios.json" }, () => {
  const real = leerConfigPrecios();
  const precio = calcularPrecioVenta(100000, real);
  assert.ok(precio > 100000);
  assert.equal(precio % real.redondeo, 0);
});
