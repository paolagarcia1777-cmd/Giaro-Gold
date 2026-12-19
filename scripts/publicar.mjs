// Publica la página en un solo paso: aplica tus ajustes, construye dist/, revisa que no se
// suba nada privado y lo sube a GitHub. Cloudflare Pages la publica sola en 1–2 minutos.
//
// Uso:  npm run publicar -- "Cambié la foto de GG-012"
//       npm run publicar                      (usa un mensaje con la fecha)
//       npm run publicar -- --prueba          (hace todo menos subir: muestra qué se subiría)
import { spawnSync } from "node:child_process";
import { ruta, leerJSON } from "./util.mjs";

const SITIO = "https://giaro-gold.pages.dev";
// Archivos con costos, margen o datos del mayorista: nunca se suben (también están en .gitignore).
const PRIVADOS = ["config/precios.json", "config/privado.json", "data/productos.json", "data/reporte.md", "data/fuente/mayorista.json"];

const args = process.argv.slice(2);
const PRUEBA = args.includes("--prueba");
const ahora = new Date().toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });
const mensaje = args.filter((a) => a !== "--prueba").join(" ").trim() || `Actualizar la página (${ahora})`;

const paso = (texto) => console.log(`\n▸ ${texto}`);
const fallar = (texto) => { console.error(`\n✖ ${texto}`); process.exit(1); };

function correr(comando, opciones = {}) {
  const r = spawnSync(comando, { shell: true, stdio: "inherit", cwd: ruta(), ...opciones });
  return r.status === 0;
}
function git(...a) {
  // maxBuffer amplio: si cambian todas las páginas, el diff que se revisa pasa de 1 MB.
  const r = spawnSync("git", a, { cwd: ruta(), encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0) fallar(`git ${a[0]} falló:\n${(r.error?.message || r.stderr || r.stdout || "").trim().slice(0, 2000)}`);
  return r.stdout.trim();
}

paso("Aplicando tus ajustes (data/ajustes.json y config/precios.json)");
{ // su reporte es privado y largo: solo se muestra si algo falla
  const r = spawnSync("npm run precios --silent", { shell: true, cwd: ruta(), encoding: "utf8" });
  if (r.status !== 0) { console.error((r.stdout || "") + (r.stderr || "")); fallar("No se pudieron generar los productos. Revisa el mensaje de arriba."); }
}

paso("Revisando la regla de precios");
if (!correr("npm test --silent", { stdio: "ignore" })) fallar("Las pruebas de precios fallaron. Corre npm test para ver el detalle.");

paso("Construyendo la página (dist/)");
if (!correr("npm run construir --silent")) fallar("No se pudo construir la página. Revisa el mensaje de arriba; no se subió nada.");

paso("Revisando qué se va a subir");
git("add", "-A");
const archivos = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
if (!archivos.length) {
  console.log("  No hay cambios nuevos: la página en internet ya está al día.");
  process.exit(0);
}
// 1) Ningún archivo privado
const privados = archivos.filter((f) => PRIVADOS.includes(f) || /\.pdf$/i.test(f) || /(^|\/)\.env/.test(f));
if (privados.length) {
  git("reset", "-q");
  fallar(`Iba a subir archivos privados: ${privados.join(", ")}.\n  No se subió nada. Revisa que sigan en .gitignore.`);
}
// 2) Ningún dato del mayorista dentro de los cambios
const prohibidos = leerJSON(ruta("config", "privado.json"), {}).prohibidos_en_sitio || [];
const agregado = git("diff", "--cached", "-U0", "--no-color").split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
const malo = prohibidos.find((x) => agregado.some((l) => l.includes(x)));
if (malo) {
  git("reset", "-q");
  fallar(`Los cambios contienen un dato privado del mayorista ("${malo}"). No se subió nada.`);
}
const resumen = archivos.filter((f) => !f.startsWith("dist/"));
console.log(`  ${archivos.length} archivo(s) cambiaron (${archivos.length - resumen.length} de la página construida en dist/).`);
resumen.slice(0, 15).forEach((f) => console.log(`   · ${f}`));
if (resumen.length > 15) console.log(`   · … y ${resumen.length - 15} más`);

if (PRUEBA) {
  git("reset", "-q");
  console.log("\n✔ Prueba terminada: no se subió nada (quita --prueba para subirlo).");
  process.exit(0);
}

paso(`Guardando el cambio: "${mensaje}"`);
git("commit", "-q", "-m", mensaje);

paso("Subiendo a GitHub");
if (!correr("git push")) {
  fallar("No se pudo subir. Si dice que hay cambios en GitHub que no tienes, corre  git pull  y vuelve a intentarlo.\n  Tu cambio quedó guardado en tu computador; solo falta subirlo.");
}
console.log(`\n✔ Listo. Cloudflare actualiza ${SITIO} en 1–2 minutos (recarga con Ctrl+F5).`);
