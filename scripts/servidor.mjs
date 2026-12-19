// Servidor local para ver el sitio: npm run dev → http://localhost:3000
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { ruta } from "./util.mjs";

const DIST = ruta("dist");
const PUERTO = Number(process.env.PORT) || 3000;
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain" };

if (!fs.existsSync(DIST)) { console.error("No existe dist/. Corre: npm run construir"); process.exit(1); }

const servidor = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let archivo = path.join(DIST, p);
  if (!archivo.startsWith(DIST)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(archivo) && fs.statSync(archivo).isDirectory()) archivo = path.join(archivo, "index.html");
  if (!fs.existsSync(archivo)) {
    res.writeHead(404, { "Content-Type": TIPOS[".html"] });
    fs.createReadStream(path.join(DIST, "404.html")).pipe(res);
    return;
  }
  res.writeHead(200, { "Content-Type": TIPOS[path.extname(archivo)] || "application/octet-stream" });
  fs.createReadStream(archivo).pipe(res);
});

// Si el puerto está ocupado (por ejemplo, otra ventana con el sitio abierto), prueba el siguiente.
let puerto = PUERTO;
servidor.on("error", (e) => {
  if (e.code === "EADDRINUSE" && puerto < PUERTO + 20) {
    console.log(`El puerto ${puerto} está ocupado, probando ${puerto + 1}…`);
    servidor.listen(++puerto);
  } else throw e;
});
servidor.on("listening", () => console.log(`Giaro Gold en http://localhost:${puerto}  (Ctrl+C para detener)`));
servidor.listen(puerto);
