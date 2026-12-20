// Decoración de Navidad del inicio: saludo con pino y esferas, adorno de Arma tu pulsera, cajas de regalo al final y copos de nieve.
// Se prende y se apaga en data/ajustes.json → navidad (scripts/construir.mjs lo agrega solo al inicio).
(() => {
  const raiz = document.documentElement;
  if (!raiz.classList.contains("navidad")) return; // ya pasó la fecha
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const grande = () => raiz.clientWidth >= 760;
  // Azar repetible: los adornos salen iguales cada vez que se dibujan
  const azar = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const lienzo = (c, w, h) => { const d = Math.min(devicePixelRatio || 1, 2); c.width = w * d; c.height = h * d; const x = c.getContext("2d"); x.scale(d, d); return x; };

  // ---------- copos ----------
  function dibujoCopo(color, borde, lado) {
    const c = document.createElement("canvas"), x = lienzo(c, lado, lado), r = lado * .4;
    x.translate(lado / 2, lado / 2); x.strokeStyle = color; x.lineWidth = Math.max(1, lado * .055); x.lineCap = "round";
    if (borde) { x.shadowColor = borde; x.shadowBlur = lado * .12; }
    for (let i = 0; i < 6; i++) {
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -r);
      for (const [p, l] of [[.45, .26], [.72, .2]]) { x.moveTo(-r * l, -r * (p + l * .8)); x.lineTo(0, -r * p); x.lineTo(r * l, -r * (p + l * .8)); }
      x.stroke(); x.rotate(Math.PI / 3);
    }
    return c;
  }
  // centro: transparencia de los copos que pasan por el medio (detrás del texto)
  function nevar(canvas, { total, colores, tam, centro = 1 }) {
    const tipos = colores.map(([c, b]) => dibujoCopo(c, b, 44)), r = azar(7);
    let W, H, x, id = 0, antes = 0, aLaVista = true;
    const copos = Array.from({ length: total }, (_, i) => ({ x: (i + r()) / total, y: r(), t: tam[0] + r() ** 1.5 * (tam[1] - tam[0]), g: r() * 6.28, v: .6 + r() * .7, f: r() * 6.28, d: tipos[Math.floor(r() * tipos.length)] }));
    const pintar = (dt) => {
      if (!x) return;
      x.clearRect(0, 0, W, H);
      for (const c of copos) {
        c.y += dt * c.v * (14 + c.t * 1.3) / H; c.f += dt * .7; c.g += dt * .25 * (c.v - .9);
        if (c.y * H > H + c.t) { c.y = -c.t / H; c.x = Math.random(); }
        const medio = Math.abs(c.x - .5) < (W >= 760 ? .17 : .4) ? centro : 1;
        x.save(); x.globalAlpha = (.55 + .4 * Math.min(1, c.t / tam[1])) * medio;
        x.translate(c.x * W + Math.sin(c.f) * 14, c.y * H); x.rotate(c.g); x.drawImage(c.d, -c.t / 2, -c.t / 2, c.t, c.t); x.restore();
      }
    };
    const paso = (t) => { pintar(Math.min(.05, Math.max(0, t - antes) / 1000)); antes = t; id = requestAnimationFrame(paso); };
    // Se detiene cuando no se ve (otra pestaña o fuera de la pantalla), para no gastar batería
    const mover = () => { cancelAnimationFrame(id); if (!document.hidden && aLaVista && !quieto) { antes = performance.now(); id = requestAnimationFrame(paso); } };
    new ResizeObserver(() => { W = canvas.clientWidth; H = canvas.clientHeight; if (W && H) { x = lienzo(canvas, W, H); pintar(0); } }).observe(canvas);
    new IntersectionObserver(([e]) => { aLaVista = e.isIntersecting; mover(); }).observe(canvas);
    document.addEventListener("visibilitychange", mover);
  }

  // ---------- esferas (como los balines: lisas y diamantadas) ----------
  const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <radialGradient id="e-oro" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#fff3c9"/><stop offset=".28" stop-color="#e3bf62"/><stop offset=".7" stop-color="#b18a35"/><stop offset="1" stop-color="#6e5118"/></radialGradient>
    <radialGradient id="e-perla" cx=".36" cy=".3" r=".82"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#f3e9d6"/><stop offset="1" stop-color="#b9a784"/></radialGradient>
    <linearGradient id="e-tapa" x1="0" x2="1"><stop offset="0" stop-color="#8a6b28"/><stop offset=".45" stop-color="#f1dc9d"/><stop offset="1" stop-color="#7d6326"/></linearGradient>
  </defs></svg>`;
  const esfera = (tipo) => {
    const diam = tipo === "diamantada";
    const cortes = diam ? [24, 18, 11, 4].map((rx) => `<ellipse cx="30" cy="40" rx="${rx}" ry="25.5" transform="rotate(32 30 40)"/>`).join("") : "";
    return `<svg viewBox="0 0 60 68"><circle cx="30" cy="5" r="3.6" fill="none" stroke="#a68636" stroke-width="1.6"/><rect x="23.5" y="8" width="13" height="8" rx="1.5" fill="url(#e-tapa)"/>
      <circle cx="30" cy="40" r="26" fill="url(#${tipo === "perla" ? "e-perla" : "e-oro"})"/>${diam ? `<g fill="none" stroke="#6e5118" stroke-opacity=".55" stroke-width="1.5">${cortes}</g><g fill="none" stroke="#fff6d8" stroke-opacity=".75" stroke-width="1" transform="translate(1.4 .6)">${cortes}</g>` : ""}
      <ellipse cx="21" cy="29" rx="6.5" ry="4" transform="rotate(-38 21 29)" fill="#fff" opacity="${diam ? .55 : .7}"/></svg>`;
  };
  // [posición en %, largo del hilo, tamaño, tipo, 1 = solo en pantallas anchas]
  const colgar = (lista) => `<div class="nav-esferas" aria-hidden="true">${lista.map(([x, h, w, t, a], i) => `<div class="colgante${a ? " solo-ancho" : ""}" style="--x:${x}%;--h:${h}px;--w:${w}px;--r:${(-i * 1.3).toFixed(1)}s">${esfera(t)}</div>`).join("")}</div>`;

  // ---------- pino ----------
  const VERDES = [["#16301f", "#1f4029"], ["#234a30", "#2f5d3d"], ["#3b6d48", "#588a5f"]], ORO = ["#fff3c9", "#d8b052", "#7a5a1c"], BAYA = ["#f0a3ac", "#a32a3c", "#4b0f1a"];
  function ramita(x, px, py, ang, largo, capa, r) {
    const [c1, c2] = VERDES[capa]; x.save(); x.translate(px, py); x.rotate(ang); x.lineCap = "round";
    x.strokeStyle = "#4a3a22"; x.lineWidth = 1.1; x.beginPath(); x.moveTo(0, 0); x.lineTo(largo * .9, 0); x.stroke(); x.lineWidth = 1.25;
    for (let d = 0; d <= largo; d += 1.9) for (const s of [-1, 1]) {
      const l = largo * (.46 - .2 * d / largo) * (.8 + r() * .4), a = s * (.62 + r() * .22);
      x.strokeStyle = r() < .5 ? c1 : c2; x.beginPath(); x.moveTo(d, 0); x.lineTo(d + Math.cos(a) * l, Math.sin(a) * l); x.stroke();
    }
    x.restore();
  }
  function bola(x, px, py, rad, [a, b, c]) {
    const g = x.createRadialGradient(px - rad * .35, py - rad * .4, rad * .1, px, py, rad);
    g.addColorStop(0, a); g.addColorStop(.45, b); g.addColorStop(1, c); x.fillStyle = g; x.beginPath(); x.arc(px, py, rad, 0, 6.29); x.fill();
  }

  // ---------- saludo ----------
  const s = document.querySelector("[data-saludo]");
  if (!s) return;
  const frase = s.querySelector("[data-enero]");
  if (new Date().getMonth() === 0) frase.textContent = frase.dataset.enero; // en enero ya no dice "Este diciembre"
  document.body.insertAdjacentHTML("afterbegin", DEFS);
  const copos = document.createElement("canvas"), pino = document.createElement("canvas");
  for (const c of [copos, pino]) c.setAttribute("aria-hidden", "true");
  s.prepend(copos, pino);
  pino.insertAdjacentHTML("afterend", colgar([[7, 46, 40, "diamantada"], [19, 22, 30, "perla"], [81, 26, 30, "oro"], [93, 50, 40, "diamantada"], [29, 12, 34, "oro", 1], [71, 10, 34, "perla", 1], [13, 110, 46, "oro", 1], [87, 106, 46, "diamantada", 1]]));
  new ResizeObserver(() => {
    const W = s.clientWidth, H = s.clientHeight, x = lienzo(pino, W, H), r = azar(5), g = grande() ? 1.5 : 1, alcance = W * (grande() ? .36 : .34);
    for (let capa = 0; capa < 3; capa++) for (const lado of [0, 1]) for (let d = 0; d < alcance; d += 6.5 * g) {
      ramita(x, lado ? W - d : d, (r() * 5 - 2) * g, lado ? Math.PI - (.2 + r() * .95) : .2 + r() * .95, 25 * g * (1.1 - .55 * d / alcance) * (.8 + r() * .4), capa, r);
    }
    for (const f of [.05, .13, .24, .31]) for (const lado of [0, 1]) for (const [dx, dy] of [[-4, 3], [4, 2], [0, 9]]) bola(x, (lado ? 1 - f : f) * W + dx * g, (4 + dy) * g, 4 * g, ORO);
  }).observe(s);
  nevar(copos, { total: grande() ? 46 : 24, colores: [["#ffffff"], ["#f3dfae"]], tam: [8, 22], centro: .35 });

  // Lienzo que se vuelve a dibujar cuando cambia el ancho de su caja
  function dibujo(caja, alto, pintar) {
    const c = document.createElement("canvas"); caja.prepend(c); let w = 0;
    new ResizeObserver(() => { const W = caja.clientWidth; if (!W || W === w) return; w = W; const H = alto(); c.style.height = H + "px"; pintar(lienzo(c, W, H), W, H); }).observe(caja);
  }

  // ---------- Arma tu pulsera: pino en las esquinas y esferas colgantes ----------
  const banda = document.querySelector(".banda--crema");
  if (banda) {
    const z = document.createElement("div"); z.className = "nav-banda"; z.setAttribute("aria-hidden", "true"); banda.append(z);
    z.innerHTML = colgar([[7, 40, 38, "diamantada"], [18, 16, 28, "perla"], [82, 20, 28, "oro"], [93, 44, 38, "diamantada"], [13, 88, 44, "oro", 1], [25, 22, 34, "diamantada", 1], [75, 18, 34, "perla", 1], [87, 92, 44, "oro", 1]]);
    dibujo(z, () => 110, (x, W) => {
      const r = azar(9), g = grande() ? 1.35 : 1, alcance = W * (grande() ? .28 : .33);
      for (let capa = 0; capa < 3; capa++) for (const lado of [0, 1]) for (let d = 0; d < alcance; d += 6.5 * g) {
        ramita(x, lado ? W - d : d, (r() * 5 - 2) * g, lado ? Math.PI - (.2 + r() * .95) : .2 + r() * .95, 25 * g * (1.1 - .6 * d / alcance) * (.8 + r() * .4), capa, r);
      }
      for (const [f, tono] of [[.14, BAYA], [.43, ORO], [.74, BAYA]]) for (const lado of [0, 1]) for (const [dx, dy] of [[-4, 4], [4, 3], [0, 10]]) bola(x, (lado ? W - f * alcance : f * alcance) + dx * g, (4 + dy) * g, 4 * g, tono);
    });
  }

  // ---------- cajas de regalo antes del pie ----------
  function mono(x, px, py, e, [c1, c2, c3] = ["#a32a3c", "#7c1a2a", "#5c1220"]) {
    x.save(); x.translate(px, py); x.scale(e, e); x.lineJoin = "round";
    for (const s of [-1, 1]) {
      x.save(); x.scale(s, 1);
      x.fillStyle = c2; x.beginPath(); x.moveTo(1, 2); x.bezierCurveTo(5, 14, 7, 22, 14, 33); x.lineTo(16, 25); x.lineTo(22, 28); x.bezierCurveTo(15, 18, 9, 9, 4, 0); x.fill();
      x.fillStyle = c1; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(8, -15, 26, -17, 27, -5); x.bezierCurveTo(28, 8, 12, 10, 0, 0); x.fill();
      x.fillStyle = c3; x.beginPath(); x.moveTo(3, 0); x.bezierCurveTo(10, -7, 20, -9, 21, -3); x.bezierCurveTo(21, 3, 12, 4, 3, 0); x.fill(); x.restore();
    }
    x.fillStyle = c2; x.beginPath(); x.roundRect(-4.5, -5, 9, 10, 3); x.fill(); x.restore();
  }
  const PAPEL = [["#8f2232", "#6a1826", "#e3c272", "#c39a3f", "#8a6b28"], ["#d8b457", "#b18a35", "#8f2232", "#6a1826", "#4b0f1a"], ["#2f5d3d", "#1f4029", "#e3c272", "#c39a3f", "#8a6b28"], ["#f6eddd", "#e0d1b6", "#a32a3c", "#7c1a2a", "#5c1220"], ["#26211a", "#14110c", "#e3c272", "#c39a3f", "#8a6b28"]];
  function regalo(x, px, base, w, h, p, dib) {
    const [c1, c2, l1, l2, l3] = PAPEL[p], th = Math.max(8, h * .17), y = base - h; x.save();
    x.fillStyle = "rgba(60,45,20,.16)"; x.beginPath(); x.ellipse(px + w / 2 + 4, base, w * .58, 4.5, 0, 0, 7); x.fill();
    x.fillStyle = c1; x.fillRect(px, y, w, h); x.save(); x.beginPath(); x.rect(px, y, w, h); x.clip();
    if (dib === 1) { x.fillStyle = c2; x.globalAlpha = .55; for (let k = -h; k < w + h; k += 11) { x.beginPath(); x.moveTo(px + k, base); x.lineTo(px + k + 5, base); x.lineTo(px + k + 5 + h, y); x.lineTo(px + k + h, y); x.fill(); } }
    if (dib === 2) { x.fillStyle = l1; x.globalAlpha = .6; for (let a = 0, j = 0; a < h; a += 10, j++) for (let b = j % 2 ? 5 : 0; b < w; b += 11) { x.beginPath(); x.arc(px + b + 4, y + a + 6, 1.4, 0, 7); x.fill(); } }
    x.restore(); x.fillStyle = c2; x.globalAlpha = .5; x.fillRect(px + w * .8, y, w * .2, h); x.globalAlpha = 1;
    const cw = Math.max(7, w * .14); x.fillStyle = l2; x.fillRect(px + w / 2 - cw / 2, y, cw, h); x.fillStyle = l1; x.fillRect(px + w / 2 - cw / 2, y, cw * .6, h);
    x.fillStyle = "rgba(0,0,0,.2)"; x.fillRect(px, y + th, w, 3); x.fillStyle = c1; x.fillRect(px - 3, y, w + 6, th); x.fillStyle = c2; x.globalAlpha = .5; x.fillRect(px + w * .8, y, w * .2 + 3, th); x.globalAlpha = 1;
    x.fillStyle = "rgba(255,255,255,.25)"; x.fillRect(px - 3, y, w + 6, 1.6); x.fillStyle = l1; x.fillRect(px + w / 2 - cw / 2, y, cw, th);
    mono(x, px + w / 2, y - 3, Math.min(1.05, w / 62), [l1, l2, l3]); x.restore();
  }
  const regalos = document.querySelector("[data-regalos]");
  if (regalos) dibujo(regalos, () => regalos.clientHeight, (x, W, H) => {
    const r = azar(17), g = grande() ? 1.25 : 1, base = H - 10;
    x.fillStyle = "#fbf6ee"; x.fillRect(0, H - 16 * g, W, 16 * g); // el piso es del color del pie
    const fila = (y, [w0, w1], [h0, h1], paso, ini) => {
      const n = Math.max(1, Math.round((W - ini) / (paso * g))), real = (W - ini * 2) / n; let p = Math.floor(r() * 5);
      for (let i = 0; i < n; i++, p = (p + 1 + Math.floor(r() * 2)) % 5) { const w = (w0 + r() * w1) * g, h = (h0 + r() * h1) * g; regalo(x, ini + i * real + (real - w) / 2, y, w, h, p, i % 3); }
    };
    fila(base - 12 * g, [54, 22], [58, 38], 76, -22); fila(base, [38, 16], [28, 18], 96, 14);
  });

  // ---------- nieve en toda la página ----------
  const nieve = document.createElement("canvas");
  nieve.className = "nav-nieve"; nieve.setAttribute("aria-hidden", "true"); document.body.append(nieve);
  nevar(nieve, { total: grande() ? 60 : 28, colores: [["#c39a3f"], ["#d9bd78"], ["#ffffff", "#8d7a52"]], tam: [12, 30] });
})();
