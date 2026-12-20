/* Giaro Gold · lógica del sitio (sin dependencias) */
(function () {
  "use strict";
  const N = window.NEGOCIO;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CLAVE_CARRITO = "gg_pedido_v2";
  const CLAVE_CIUDAD = "gg_ciudad_v1";
  const registro = new Map(); // id → producto público
  const COLECCION = {
    propio: { nombre: "Tejidos", entrega: "entrega inmediata", ruta: "/tejidos/" },
    encargo: { nombre: "Joyas", entrega: `tiempo de entrega: ${N.entrega_encargo_dias}`, ruta: "/joyas/" },
  };

  /* ---------- utilidades ---------- */
  const miles = (v) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const cop = (v) => (v == null ? "Precio a consultar" : "$" + miles(v));
  const normal = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } };
  const enlaceWA = (texto) => `https://wa.me/${N.whatsapp}?text=${encodeURIComponent(texto)}`;
  const abrirWA = (texto) => window.open(enlaceWA(texto), "_blank", "noopener");
  const tipoDe = (id) => registro.get(id)?.tipo || (String(id).startsWith("GG-") ? "propio" : "encargo");
  // Orden por defecto (igual que en construir.mjs): disponibles primero, luego destacados.
  const ordenBase = (lista) => [...lista].sort((a, b) => (b.disponible - a.disponible) || (b.destacado - a.destacado));
  const demorar = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* ---------- volver al mismo lugar ----------
     Al tocar una joya se guarda en el historial dónde estaba la persona (qué joya tocó, cuántas
     joyas había cargadas, la posición del carrusel). Al regresar con "atrás", la página vuelve
     justo a esa joya, aunque el navegador haya tenido que cargarla de nuevo
     (pasa en celulares y en los navegadores de Instagram o WhatsApp). */
  const navegacion = performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
  const volviendo = navegacion && (navegacion.type === "back_forward" || navegacion.type === "reload");
  const lugarGuardado = volviendo ? (history.state && history.state.lugar) || null : null;
  const datosLugar = {}; // nombre → función que da un dato extra (joyas mostradas, carrusel)
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const ANCLA = ".tarjeta, .carrusel__item, .circulo, .sugerencia";
  function guardarLugar(enlace) {
    const lugar = { y: Math.round(scrollY) };
    for (const [k, f] of Object.entries(datosLugar)) lugar[k] = f();
    if (enlace) {
      const ancla = enlace.closest(ANCLA) || enlace;
      lugar.href = enlace.getAttribute("href");
      lugar.arriba = Math.round(ancla.getBoundingClientRect().top);
    }
    try { history.replaceState({ ...(history.state || {}), lugar }, ""); } catch { /* sin historial */ }
  }
  const guardarLugarLuego = demorar(() => guardarLugar(), 250);
  addEventListener("scroll", guardarLugarLuego, { passive: true });
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || a.target === "_blank" || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    guardarLugar(a);
  }, true);
  function restaurarLugar() {
    if (!lugarGuardado) return;
    let y = lugarGuardado.y || 0;
    if (lugarGuardado.href) {
      const enlace = $$("main a[href]").find((a) => a.getAttribute("href") === lugarGuardado.href && a.getClientRects().length);
      if (enlace) y = (enlace.closest(ANCLA) || enlace).getBoundingClientRect().top + scrollY - (lugarGuardado.arriba || 0);
    }
    scrollTo(0, Math.max(0, y));
  }

  let temporizador;
  function aviso(texto) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = texto;
    t.classList.add("visible");
    clearTimeout(temporizador);
    temporizador = setTimeout(() => t.classList.remove("visible"), 2200);
  }
  const registrar = (lista) => lista.forEach((p) => registro.set(p.id, p));

  let cacheProductos = null;
  async function cargarProductos() {
    if (!cacheProductos) {
      cacheProductos = fetch("/data/productos.json").then((r) => r.json()).then((d) => d.productos);
      cacheProductos.catch(() => { cacheProductos = null; });
    }
    const lista = await cacheProductos;
    registrar(lista);
    return lista;
  }

  /* ---------- ícono y tarjeta (la misma tarjeta existe en scripts/construir.mjs) ---------- */
  const ICONO_BOLSA_MAS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/><path d="M12 11.5v5M9.5 14h5"/></svg>`;

  function tarjeta(p) {
    const url = `/producto/${esc(p.slug)}/`;
    return `<article class="tarjeta">
  <div class="tarjeta__foto">
    <a href="${url}" tabindex="-1" aria-hidden="true"><img src="/${esc(p.miniatura)}" alt="" loading="lazy" decoding="async" width="600" height="750"></a>
    ${p.disponible ? `<button type="button" class="tarjeta__agregar" data-agregar="${esc(p.id)}" aria-label="Agregar ${esc(p.nombre)} al pedido" title="Agregar al pedido">${ICONO_BOLSA_MAS}</button>` : `<span class="agotado">Agotado</span>`}
  </div>
  <h3 class="tarjeta__nombre"><a href="${url}">${esc(p.nombre)}</a></h3>
  <p class="tarjeta__ref">Ref. ${esc(p.referencia)}</p>
  <p class="tarjeta__precio">${cop(p.precio_venta)}</p>
</article>`;
  }

  /* ---------- ciudad ---------- */
  const ciudadGuardada = () => leer(CLAVE_CIUDAD, "");
  const conocidas = () => [...N.ciudades_envio_gratis, ...N.otras_ciudades];
  const esGratis = (c) => N.ciudades_envio_gratis.some((g) => normal(g) === normal(c));

  function opcionesCiudad(select) {
    select.innerHTML =
      `<option value="">Elige tu ciudad…</option>` +
      `<optgroup label="Envío gratis">${N.ciudades_envio_gratis.map((c) => `<option>${esc(c)}</option>`).join("")}</optgroup>` +
      `<optgroup label="Otras ciudades">${N.otras_ciudades.map((c) => `<option>${esc(c)}</option>`).join("")}<option value="__otra">Otra ciudad…</option></optgroup>`;
  }

  function pintarCiudad(bloque) {
    const sel = $("[data-ciudad]", bloque);
    const otra = $("[data-ciudad-otra]", bloque);
    const insignia = $(".envio-insignia", bloque);
    const c = ciudadGuardada();
    const enLista = conocidas().includes(c);
    // Si el usuario eligió "Otra ciudad…" y aún no escribe, se mantiene esa opción.
    if (sel && !(sel.value === "__otra" && !c)) sel.value = !c ? "" : enLista ? c : "__otra";
    if (otra) {
      otra.hidden = sel?.value !== "__otra";
      if (!otra.hidden && document.activeElement !== otra) otra.value = enLista ? "" : c;
    }
    if (insignia) {
      insignia.hidden = !c;
      insignia.className = "envio-insignia " + (esGratis(c) ? "envio-insignia--gratis" : "envio-insignia--coordinar");
      insignia.textContent = esGratis(c) ? `Envío gratis a ${c}` : N.mensaje_otras_ciudades;
    }
    const err = $(".error", bloque);
    if (err && c) err.hidden = true;
  }

  function iniciarCiudades() {
    $$(".ciudad").forEach((bloque) => {
      const sel = $("[data-ciudad]", bloque);
      const otra = $("[data-ciudad-otra]", bloque);
      opcionesCiudad(sel);
      sel.addEventListener("change", () => {
        if (sel.value === "__otra") { guardar(CLAVE_CIUDAD, otra.value.trim()); otra.hidden = false; otra.focus(); }
        else guardar(CLAVE_CIUDAD, sel.value);
        $$(".ciudad").forEach((b) => b !== bloque && pintarCiudad(b));
        pintarCiudad(bloque);
      });
      otra?.addEventListener("input", () => { guardar(CLAVE_CIUDAD, otra.value.trim()); $$(".ciudad").forEach(pintarCiudad); });
      pintarCiudad(bloque);
    });
  }

  /** Devuelve la ciudad elegida; si falta, muestra el error en el bloque o abre el diálogo. */
  function exigirCiudad(bloque, alElegir) {
    const c = ciudadGuardada();
    if (c) return c;
    if (bloque) {
      const err = $(".error", bloque);
      if (err) err.hidden = false;
      $("[data-ciudad]", bloque)?.focus();
      return null;
    }
    const d = $("#dialogo-ciudad");
    if (d?.showModal) {
      d.showModal();
      $("#dialogo-ciudad-ok").onclick = (e) => {
        e.preventDefault();
        const ciudad = ciudadGuardada();
        if (!ciudad) { $(".error", d).hidden = false; return; }
        d.close();
        alElegir?.(ciudad);
      };
    } else {
      const ciudad = prompt("¿A qué ciudad enviamos tu pedido?");
      if (ciudad) { guardar(CLAVE_CIUDAD, ciudad.trim()); alElegir?.(ciudad.trim()); }
    }
    return null;
  }

  /* ---------- mensajes de WhatsApp ---------- */
  // Nota que el cliente escribe para una joya (talla, color…), sin espacios ni punto final sobrantes.
  const limpiarNota = (nota) => String(nota || "").replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");

  function mensajeProducto(p, ciudad, cantidad = 1, nota = "") {
    const precio = p.precio_venta == null ? "precio a consultar" : "$" + miles(p.precio_venta);
    const cant = cantidad > 1 ? ` x${cantidad}` : "";
    const n = limpiarNota(nota);
    return `Hola, me interesa ${p.nombre}${cant} (Ref. ${p.referencia}) — ${precio}.${n ? ` Nota: ${n}.` : ""} Ciudad: ${ciudad}. ¿Está disponible?`;
  }

  // Total del pedido. Las joyas con "Precio a consultar" no suman: se avisan aparte.
  function textoTotal(items, conConsultar) {
    const total = items.reduce((s, it) => s + (it.precio || 0) * it.cantidad, 0);
    if (!items.some((it) => it.precio == null)) return "$" + miles(total);
    return total ? "$" + miles(total) + conConsultar : "a consultar";
  }

  function mensajePedido(items, ciudad) {
    let n = 0;
    const bloques = ["propio", "encargo"].map((tipo) => {
      const grupo = items.filter((it) => (it.tipo || tipoDe(it.id)) === tipo);
      if (!grupo.length) return "";
      const lineas = grupo.map((it) => {
        const sub = it.precio == null ? "precio a consultar" : "$" + miles(it.precio * it.cantidad);
        const nota = limpiarNota(it.nota);
        return `${++n}. ${it.nombre} (Ref. ${it.referencia}) x${it.cantidad} — ${sub}${nota ? `\n   Nota: ${nota}` : ""}`;
      });
      return `${COLECCION[tipo].nombre} (${COLECCION[tipo].entrega}):\n${lineas.join("\n")}`;
    }).filter(Boolean);
    return `Hola, me interesan estos productos:\n\n${bloques.join("\n\n")}\n\nTotal: ${textoTotal(items, " (+ productos a consultar)")}\nCiudad: ${ciudad}. ¿Están disponibles?`;
  }

  function pedirProducto(id, cantidad = 1, bloque = null, nota = "") {
    const p = registro.get(id);
    if (!p) return;
    const enviar = (ciudad) => abrirWA(mensajeProducto(p, ciudad, cantidad, nota));
    const c = exigirCiudad(bloque, enviar);
    if (c) enviar(c);
  }

  /* ---------- cajones (menú y pedido) ---------- */
  const velo = () => $("#velo");
  function abrirCajon(id) {
    const c = document.getElementById(id);
    if (!c) return;
    cerrarBusqueda();
    c.classList.add("abierto");
    c.setAttribute("aria-hidden", "false");
    velo().classList.add("visible");
    document.body.style.overflow = "hidden";
    $$(`[aria-controls="${id}"]`).forEach((b) => b.setAttribute("aria-expanded", "true"));
  }
  function cerrarCajones() {
    $$(".cajon.abierto").forEach((c) => { c.classList.remove("abierto"); c.setAttribute("aria-hidden", "true"); });
    $$("[data-abrir-menu][aria-expanded='true'], [data-abrir-carrito][aria-expanded='true']").forEach((b) => b.setAttribute("aria-expanded", "false"));
    velo()?.classList.remove("visible");
    document.body.style.overflow = "";
  }

  /* ---------- pedido (carrito) ---------- */
  // Cada línea del pedido tiene su propia clave (uid): la misma joya con notas distintas
  // (por ejemplo dos anillos de tallas diferentes) va en líneas separadas.
  const nuevoUid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const conUid = (lista) => { lista.forEach((it) => { it.uid ||= nuevoUid(); }); return lista; };
  let carrito = conUid(leer(CLAVE_CARRITO, []));
  const guardarCarrito = () => { guardar(CLAVE_CARRITO, carrito); pintarCarrito(); };

  function agregar(id, cantidad = 1, nota = "") {
    const p = registro.get(id);
    if (!p) return;
    const n = limpiarNota(nota);
    const it = carrito.find((x) => x.id === id && limpiarNota(x.nota) === n);
    if (it) it.cantidad += cantidad;
    else carrito.push({ uid: nuevoUid(), id, tipo: p.tipo, nombre: p.nombre, referencia: p.referencia, precio: p.precio_venta, miniatura: p.miniatura, slug: p.slug, cantidad, nota: n });
    guardarCarrito();
    aviso("Agregado a tu pedido");
  }

  function filaItem(it) {
    return `<div class="item" data-uid="${esc(it.uid)}">
      <img src="/${esc(registro.get(it.id)?.miniatura || it.miniatura)}" alt="" width="64" height="80" loading="lazy">
      <div>
        <a class="item__nombre" href="/producto/${esc(it.slug)}/">${esc(it.nombre)}</a>
        <div class="item__meta">Ref. ${esc(it.referencia)} · ${cop(it.precio)}</div>
        <button class="item__quitar" type="button" data-quitar>Quitar</button>
      </div>
      <div class="cantidad" aria-label="Cantidad">
        <button type="button" data-menos aria-label="Menos">−</button><span>${it.cantidad}</span><button type="button" data-mas aria-label="Más">+</button>
      </div>
      <input class="campo item__nota" data-nota type="text" maxlength="300" value="${esc(it.nota || "")}" placeholder="Nota: talla, color… (opcional)" aria-label="Nota para ${esc(it.nombre)}">
    </div>`;
  }

  function pintarCarrito() {
    const n = carrito.reduce((s, it) => s + it.cantidad, 0);
    $$("[data-contador-carrito]").forEach((el) => { el.textContent = n; el.hidden = n === 0; });
    const lista = $("#carrito-items");
    if (!lista) return;
    if (!carrito.length) {
      lista.innerHTML = `<p class="vacio">Tu pedido está vacío.<br>Agrega varias joyas y envíalas en un solo mensaje.</p>`;
    } else {
      lista.innerHTML = ["propio", "encargo"].map((tipo) => {
        const grupo = carrito.filter((it) => (it.tipo || tipoDe(it.id)) === tipo);
        return grupo.length ? `<p class="carrito__grupo">${COLECCION[tipo].nombre} · ${COLECCION[tipo].entrega}</p>${grupo.map(filaItem).join("")}` : "";
      }).join("");
    }
    $("#carrito-total").textContent = textoTotal(carrito, " + a consultar");
    $("#carrito-enviar").disabled = !carrito.length;
  }

  function iniciarCarrito() {
    $("#carrito-items").addEventListener("click", (e) => {
      const fila = e.target.closest(".item");
      if (!fila) return;
      const it = carrito.find((x) => x.uid === fila.dataset.uid);
      if (!it) return;
      if (e.target.closest("[data-mas]")) it.cantidad++;
      else if (e.target.closest("[data-menos]")) it.cantidad = Math.max(1, it.cantidad - 1);
      else if (e.target.closest("[data-quitar]")) carrito = carrito.filter((x) => x !== it);
      else return;
      guardarCarrito();
    });
    // La nota se guarda mientras se escribe, sin volver a pintar la lista (así no se pierde el cursor).
    $("#carrito-items").addEventListener("input", (e) => {
      if (!e.target.matches("[data-nota]")) return;
      const it = carrito.find((x) => x.uid === e.target.closest(".item")?.dataset.uid);
      if (!it) return;
      it.nota = e.target.value;
      guardar(CLAVE_CARRITO, carrito);
    });
    $("#carrito-enviar").addEventListener("click", () => {
      if (!carrito.length) return;
      const c = exigirCiudad($("#carrito .ciudad"));
      if (c) abrirWA(mensajePedido(carrito, c));
    });
    pintarCarrito();
    window.addEventListener("storage", (e) => { if (e.key === CLAVE_CARRITO) { carrito = conUid(leer(CLAVE_CARRITO, [])); pintarCarrito(); } });
  }

  /* ---------- búsqueda ---------- */
  function coincide(p, palabras) {
    const texto = normal(`${p.nombre} ${p.referencia} ${p.categoria}`);
    return palabras.every((w) => texto.includes(w));
  }
  const palabrasDe = (q) => normal(q).split(/\s+/).filter(Boolean);
  const buscar = (lista, q) => { const w = palabrasDe(q); return w.length ? ordenBase(lista).filter((p) => coincide(p, w)) : []; };

  /* Buscador del encabezado (a la derecha): muestra sugerencias mientras escribes. */
  const cabecera = () => $("#cabecera");
  function cerrarBusqueda() {
    const c = cabecera();
    if (!c?.classList.contains("buscando")) return;
    c.classList.remove("buscando");
    $("[data-abrir-busqueda]")?.setAttribute("aria-expanded", "false");
    $("#sugerencias").hidden = true;
  }
  function iniciarBuscadorCabecera() {
    const form = $("#buscador-cab");
    if (!form) return;
    const campo = $("input", form);
    const caja = $("#sugerencias");
    const q0 = new URLSearchParams(location.search).get("q");
    if (q0 && location.pathname.startsWith("/catalogo")) campo.value = q0;

    const sugerencia = (p) => `<a class="sugerencia" href="/producto/${esc(p.slug)}/">
      <img src="/${esc(p.miniatura)}" alt="" width="44" height="55" loading="lazy">
      <span><span class="sugerencia__nombre">${esc(p.nombre)}</span><span class="sugerencia__meta">${COLECCION[p.tipo].nombre} · ${cop(p.precio_venta)}</span></span>
    </a>`;

    const pintar = demorar(async () => {
      const q = campo.value.trim();
      if (q.length < 2) { caja.hidden = true; return; }
      let r;
      try { r = buscar(await cargarProductos(), q); } catch { caja.hidden = true; return; }
      if (campo.value.trim() !== q) return; // el texto cambió mientras cargaba
      caja.innerHTML = r.length
        ? r.slice(0, 6).map(sugerencia).join("") + `<a class="sugerencias__todos" href="/catalogo/?q=${encodeURIComponent(q)}">Ver todos los resultados</a>`
        : `<p class="sugerencias__vacio">No encontramos joyas con “${esc(q)}”.</p>`;
      caja.hidden = false;
    }, 140);

    campo.addEventListener("input", pintar);
    campo.addEventListener("focus", () => { cargarProductos().catch(() => {}); if (campo.value.trim().length >= 2) pintar(); });
    form.addEventListener("submit", (e) => { if (!campo.value.trim()) { e.preventDefault(); campo.focus(); } });
    form.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const enlaces = $$("a", caja);
      if (caja.hidden || !enlaces.length) return;
      e.preventDefault();
      const i = enlaces.indexOf(document.activeElement);
      const sig = e.key === "ArrowDown" ? (i + 1) % enlaces.length : i <= 0 ? -1 : i - 1;
      (sig < 0 ? campo : enlaces[sig]).focus();
    });
    document.addEventListener("click", (e) => {
      if (form.contains(e.target) || e.target.closest("[data-abrir-busqueda]")) return;
      caja.hidden = true;
      cerrarBusqueda();
    });
  }
  function alternarBusqueda() {
    const c = cabecera();
    const abrir = !c.classList.contains("buscando");
    if (!abrir) { cerrarBusqueda(); return; }
    cerrarCajones();
    c.classList.add("buscando");
    $("[data-abrir-busqueda]").setAttribute("aria-expanded", "true");
    $("#buscador-cab input").focus();
  }

  /* ---------- clics globales (delegados) ---------- */
  document.addEventListener("click", (e) => {
    const t = e.target;
    const pedir = t.closest("[data-pedir]");
    if (pedir) { e.preventDefault(); pedirProducto(pedir.dataset.pedir); return; }
    const add = t.closest("[data-agregar]");
    if (add) { e.preventDefault(); agregar(add.dataset.agregar); return; }
    if (t.closest("[data-abrir-busqueda]")) { alternarBusqueda(); return; }
    if (t.closest("[data-abrir-menu]")) { abrirCajon("cajon-menu"); return; }
    if (t.closest("[data-abrir-carrito]")) { abrirCajon("carrito"); return; }
    if (t.closest("[data-cerrar]")) cerrarCajones();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    cerrarCajones();
    cerrarBusqueda();
    const caja = $("#sugerencias");
    if (caja) caja.hidden = true;
  });

  /* ---------- selectores con texto visible (Precio / Ordenar) ---------- */
  function sincronizarSelector(select) {
    const texto = $("[data-texto]", select.closest(".selector"));
    if (texto) texto.textContent = select.selectedOptions[0]?.textContent || "";
  }

  /* ---------- páginas de colección y de categoría ---------- */
  async function iniciarListado() {
    const raiz = $("#listado");
    if (!raiz) return;
    const { tipo, cat } = raiz.dataset;
    const params = new URLSearchParams(location.search);
    // Enlaces antiguos del tipo /joyas/?cat=Dijes → página propia de la categoría
    const catVieja = params.get("cat");
    const destino = !cat && catVieja && N.categorias?.[tipo]?.[catVieja];
    if (destino) { location.replace(destino); return; }

    const grilla = $("#grilla"), mas = $("#ver-mas"), limpiar = $("#f-limpiar");
    const fPrecio = $("#f-precio"), fOrden = $("#f-orden");
    const POR_PAGINA = 30;
    let mostrados = Math.max(POR_PAGINA, Number(lugarGuardado && lugarGuardado.mostrados) || 0);
    datosLugar.mostrados = () => mostrados;
    const estado = { precio: params.get("precio") || "", orden: params.get("orden") || "" };
    fPrecio.value = estado.precio; fOrden.value = estado.orden;
    if (fPrecio.value !== estado.precio) estado.precio = fPrecio.value = "";
    if (fOrden.value !== estado.orden) estado.orden = fOrden.value = "";
    [fPrecio, fOrden].forEach(sincronizarSelector);

    let productos;
    try { productos = ordenBase((await cargarProductos()).filter((p) => p.tipo === tipo && (!cat || p.categoria === cat))); }
    catch { return; } // sin conexión: se quedan las joyas que ya vienen en la página

    function filtrar() {
      const [min, max] = estado.precio ? estado.precio.split("-").map((v) => (v === "" ? null : Number(v))) : [null, null];
      const r = productos.filter((p) => !estado.precio || (p.precio_venta != null && (min == null || p.precio_venta >= min) && (max == null || p.precio_venta <= max)));
      if (estado.orden === "menor") r.sort((a, b) => (a.precio_venta ?? Infinity) - (b.precio_venta ?? Infinity));
      else if (estado.orden === "mayor") r.sort((a, b) => (b.precio_venta ?? -1) - (a.precio_venta ?? -1));
      else if (estado.orden === "nombre") r.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
      return r;
    }

    function pintar(reiniciar = true) {
      if (reiniciar) mostrados = POR_PAGINA;
      const r = filtrar();
      grilla.innerHTML = r.length ? r.slice(0, mostrados).map(tarjeta).join("") :
        `<p class="vacio">No encontramos joyas en ese rango de precio.<br><a href="${enlaceWA("Hola, estoy buscando una joya que no encuentro en el catálogo: ")}" target="_blank" rel="noopener">Pregúntanos por WhatsApp</a></p>`;
      mas.hidden = r.length <= mostrados;
      limpiar.hidden = !(estado.precio || estado.orden);
      const u = new URLSearchParams(Object.entries(estado).filter(([, v]) => v));
      history.replaceState(history.state, "", u.toString() ? `?${u}` : location.pathname);
    }

    fPrecio.addEventListener("change", () => { estado.precio = fPrecio.value; sincronizarSelector(fPrecio); pintar(); });
    fOrden.addEventListener("change", () => { estado.orden = fOrden.value; sincronizarSelector(fOrden); pintar(); });
    mas.addEventListener("click", () => { mostrados += POR_PAGINA; pintar(false); });
    limpiar.addEventListener("click", () => {
      estado.precio = estado.orden = fPrecio.value = fOrden.value = "";
      [fPrecio, fOrden].forEach(sincronizarSelector);
      pintar();
    });
    if (estado.precio || estado.orden || mostrados > POR_PAGINA) pintar(false);
  }

  /* La categoría actual queda a la vista en la fila de categorías (sin mover la página). */
  function centrarChipActual() {
    const fila = $(".chips");
    const act = $(".chip[aria-current='page']", fila || document);
    if (!fila || !act || fila.scrollWidth <= fila.clientWidth) return;
    fila.scrollLeft = act.offsetLeft - fila.offsetLeft - (fila.clientWidth - act.offsetWidth) / 2;
  }

  /* ---------- inicio: carrusel de joyas (se desliza con el dedo o con las flechas) ---------- */
  // Carruseles del inicio (las joyas de arriba y las categorías). `clave` identifica cada uno
  // para volver al mismo lugar; el de arriba además avanza solo (data-carrusel-auto).
  function iniciarCarruseles() {
    $$("[data-carrusel]").forEach((raiz, k) => iniciarCarrusel(raiz, k ? `carrusel${k}` : "carrusel"));
  }

  function iniciarCarrusel(raiz, clave) {
    const pista = $("[data-carrusel-pista]", raiz);
    const ant = $("[data-carrusel-ant]", raiz);
    const sig = $("[data-carrusel-sig]", raiz);
    const progreso = $("[data-carrusel-progreso]", raiz);
    const automatico = raiz.hasAttribute("data-carrusel-auto");

    // Carrusel infinito: las fotos se repiten antes y después (copias ocultas para lectores de
    // pantalla). Cuando el carrusel se detiene sobre una copia, salta sin que se note a la misma
    // foto del grupo del centro. Así, después de la última foto sigue la primera, sin fin.
    const originales = [...pista.children];
    const n = originales.length;
    const paso = () => originales[0].getBoundingClientRect().width + (parseFloat(getComputedStyle(pista).columnGap) || 0);
    const infinito = n > 1;
    if (infinito) {
      const copiar = (el) => {
        const c = el.cloneNode(true);
        c.setAttribute("aria-hidden", "true");
        c.tabIndex = -1;
        c.querySelectorAll("img").forEach((img) => { img.alt = ""; });
        return c;
      };
      // Una copia antes, y después las que hagan falta para que la pantalla nunca quede vacía.
      const despues = Math.ceil(pista.clientWidth / (paso() * n)) + 1;
      pista.prepend(...originales.map(copiar));
      for (let r = 0; r < despues; r++) pista.append(...originales.map(copiar));
    }
    const vuelta = () => paso() * n; // ancho de un grupo completo de fotos
    let ocupado = false; // dedo o mouse encima: no se salta mientras se arrastra
    const normalizar = () => {
      if (!infinito || ocupado) return;
      const W = vuelta();
      const x = pista.scrollLeft;
      if (x < W - 1 || x > 2 * W - 1) pista.scrollLeft = ((((x - W) % W) + W) % W) + W;
    };
    let reposo = null;
    const actualizar = () => {
      if (!progreso) return;
      const i = ((Math.round(pista.scrollLeft / paso()) % n) + n) % n;
      progreso.style.width = `${((i + 1) / n) * 100}%`;
    };
    // Antes de avanzar con las flechas se vuelve al grupo del centro, para nunca chocar con un extremo.
    const mover = (dir) => {
      clearTimeout(reposo);
      normalizar();
      pista.scrollBy({ left: dir * paso(), behavior: "smooth" });
    };

    // Saltar solo cuando el carrusel quedó quieto (así no se corta el deslizamiento).
    const alReposar = () => { clearTimeout(reposo); reposo = setTimeout(normalizar, 160); };
    pista.addEventListener("scroll", () => { actualizar(); alReposar(); }, { passive: true });
    if ("onscrollend" in window) pista.addEventListener("scrollend", () => { clearTimeout(reposo); normalizar(); });

    // Un deslizamiento nunca abre la joya, aunque la foto apenas se haya movido.
    let ignorarClic = false;
    pista.addEventListener("click", (e) => {
      if (ignorarClic) { e.preventDefault(); e.stopPropagation(); ignorarClic = false; }
    }, true);
    let toque = null;
    pista.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      toque = { x: t.clientX, y: t.clientY };
      ocupado = true;
    }, { passive: true });
    const finToque = (e) => {
      ocupado = false;
      const t = e.changedTouches[0];
      if (toque && t && (Math.abs(t.clientX - toque.x) > 10 || Math.abs(t.clientY - toque.y) > 10)) {
        ignorarClic = true;
        setTimeout(() => { ignorarClic = false; }, 500);
      }
      toque = null;
      alReposar();
    };
    pista.addEventListener("touchend", finToque, { passive: true });
    pista.addEventListener("touchcancel", finToque, { passive: true });

    // Avance automático suave; se detiene en cuanto la persona toca, desliza o usa las flechas.
    let reloj = null;
    let encima = false;
    const detener = () => { clearInterval(reloj); reloj = null; };
    if (automatico && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reloj = setInterval(() => {
        if (document.hidden || encima) return;
        mover(1);
      }, 7000);
      ["pointerdown", "touchstart", "keydown", "focusin"].forEach((ev) => pista.addEventListener(ev, detener, { passive: true }));
      pista.addEventListener("wheel", (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) detener(); }, { passive: true });
      raiz.addEventListener("mouseenter", () => { encima = true; });
      raiz.addEventListener("mouseleave", () => { encima = false; });
    }

    // Computador: arrastrar con el mouse; al soltar se acomoda en la foto siguiente o anterior.
    let arrastre = null;
    pista.addEventListener("dragstart", (e) => e.preventDefault());
    pista.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      arrastre = { x: e.clientX, izq: pista.scrollLeft, movio: false };
    });
    addEventListener("pointermove", (e) => {
      if (!arrastre) return;
      const dx = e.clientX - arrastre.x;
      if (!arrastre.movio) {
        if (Math.abs(dx) < 6) return;
        arrastre.movio = true;
        ocupado = true;
        pista.classList.add("arrastrando");
        detener();
      }
      pista.scrollLeft = arrastre.izq - dx;
    });
    const soltar = (e) => {
      if (!arrastre) return;
      const { x, izq, movio } = arrastre;
      arrastre = null;
      if (!movio) return;
      ocupado = false;
      pista.classList.remove("arrastrando");
      ignorarClic = true;
      setTimeout(() => { ignorarClic = false; }, 300);
      // Cuántas fotos se arrastró (al menos una si el arrastre fue claro), contando desde donde empezó.
      const dx = e.clientX - x;
      const p = paso();
      let k = Math.round(-dx / p);
      if (k === 0 && Math.abs(dx) > 30) k = dx < 0 ? 1 : -1;
      pista.scrollTo({ left: (Math.round(izq / p) + k) * p, behavior: "smooth" });
    };
    addEventListener("pointerup", soltar);
    addEventListener("pointercancel", soltar);

    // Posición inicial: la primera foto del grupo del centro (o donde estaba al volver de una joya).
    if (infinito) pista.scrollLeft = vuelta();
    datosLugar[clave] = () => Math.round(pista.scrollLeft);
    pista.addEventListener("scroll", guardarLugarLuego, { passive: true });
    if (lugarGuardado && lugarGuardado[clave]) { pista.scrollLeft = lugarGuardado[clave]; normalizar(); detener(); }
    ant.addEventListener("click", () => { detener(); mover(-1); });
    sig.addEventListener("click", () => { detener(); mover(1); });
    // Al cambiar el tamaño de la ventana se mantiene la misma foto al comienzo.
    let pasoActual = paso();
    addEventListener("resize", () => {
      const i = Math.round(pista.scrollLeft / pasoActual);
      pasoActual = paso();
      pista.scrollLeft = i * pasoActual;
      normalizar();
      actualizar();
    });
    actualizar();
  }

  /* ---------- guía de tallas (ventana con las tablas del catálogo) ---------- */
  function iniciarGuiaTallas() {
    const d = $("#guia-tallas");
    if (!d?.showModal) return;
    $$("[data-abrir-guia]").forEach((b) => b.addEventListener("click", () => d.showModal()));
    // Un toque fuera de la ventana la cierra.
    d.addEventListener("click", (e) => {
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
  }

  /* ---------- Botón flotante: sube un poco cuando aparece la franja negra del final, para no taparla ---------- */
  function iniciarFlotante() {
    const barra = $("[data-pie-barra]"), boton = $(".wa-flotante");
    if (!barra || !boton || !("IntersectionObserver" in window)) return;
    new IntersectionObserver(([e]) => boton.classList.toggle("wa-flotante--arriba", e.isIntersecting)).observe(barra);
  }

  /* ---------- Arma tu pulsera: el formulario se envía como un solo mensaje de WhatsApp ---------- */
  function iniciarArma() {
    const form = $("[data-arma]");
    if (!form) return;
    const error = $("[data-arma-error]", form);
    const CAMPOS = [["arma-hilo", "Hilo"], ["arma-balines", "Balines"], ["arma-neoprenos", "Neoprenos"], ["arma-herraje", "Herraje"], ["arma-talla", "Talla"], ["arma-notas", "Detalles"]];
    const fila = (id) => $(`[data-arma-fila="${id}"]`, form);
    // Lo marcado en una lista, por grupos: "Chino 1.0 mm negro y rojo · Chino 1.5 mm negro"
    const enLista = (v) => (v.length > 1 ? `${v.slice(0, -1).join(", ")} y ${v[v.length - 1]}` : v[0]);
    const marcado = (f, conPrecio) => $$("[data-arma-grupo]", f).map((g) => {
      const v = $$("input:checked", g).map((i) => i.value + (conPrecio && i.dataset.precio ? ` (${i.dataset.precio})` : ""));
      return v.length ? `${g.dataset.armaGrupo} ${enLista(v)}`.trim() : "";
    }).filter(Boolean).join(" · ");
    const valorDe = (id, conPrecio) => {
      if (id === "arma-ciudad") return ciudadGuardada();
      const f = fila(id);
      if (!f) return "";
      return $("[data-arma-grupo]", f) ? marcado(f, conPrecio) : form.elements[id].value.trim();
    };
    // Cada fila muestra a la derecha lo que se eligió, para verlo sin tener que desplegarla.
    const pintarFilas = () => $$("[data-arma-fila]", form).forEach((f) => {
      const v = valorDe(f.dataset.armaFila).replace(/\s+/g, " ");
      const texto = $(".arma-fila__valor", f);
      texto.textContent = v || texto.dataset.vacio;
      f.classList.toggle("llena", !!v);
      // Un punto en la pestaña recuerda que ahí hay algo marcado.
      const grupos = $$("[data-arma-grupo]", f);
      $$("[data-arma-pestana]", f).forEach((b, i) => b.classList.toggle("marcada", !!$("input:checked", grupos[i])));
    });
    $$("[data-arma-pestana]", form).forEach((b) => b.addEventListener("click", () => {
      const f = b.closest("[data-arma-fila]");
      $$("[data-arma-pestana]", f).forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      $$("[data-arma-grupo]", f).forEach((g, i) => { g.hidden = i !== Number(b.dataset.armaPestana); });
    }));
    $$("[data-arma-fila]", form).forEach((f) => {
      // Una sola fila abierta a la vez (en computador, una por cada columna).
      f.addEventListener("toggle", () => {
        if (!f.open) return;
        const zona = matchMedia("(min-width: 900px)").matches ? f.closest("[data-arma-bloque]") : form;
        $$("[data-arma-fila][open]", zona).forEach((o) => { if (o !== f) o.open = false; });
      });
      // Al desplegar una fila de escribir, el cursor queda listo en la casilla.
      $("summary", f).addEventListener("click", () => setTimeout(() => {
        if (f.open) $("textarea", f)?.focus({ preventScroll: true });
      }));
    });
    // En el celular, el botón flotante de WhatsApp se esconde mientras queda encima del formulario
    // (tapaba las opciones, y el formulario ya tiene su propio botón de WhatsApp).
    const flotante = $(".wa-flotante");
    if (flotante && "IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => flotante.classList.toggle("wa-flotante--escondido", e.isIntersecting), { rootMargin: "-85% 0px 0px 0px" }).observe(form);
    }
    document.addEventListener("change", pintarFilas);
    pintarFilas();
    form.addEventListener("input", () => { error.hidden = true; pintarFilas(); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const datos = CAMPOS.map(([id, nombre]) => [nombre, valorDe(id, true)]).filter(([, v]) => v);
      if (!datos.length) { error.hidden = false; fila("arma-hilo").open = true; return; }
      if (!ciudadGuardada()) fila("arma-ciudad").open = true;
      const ciudad = exigirCiudad($(".ciudad", form));
      if (!ciudad) return;
      abrirWA([
        `Hola ${N.marca}, quiero armar mi pulsera:`,
        ...datos.map(([nombre, v]) => `• ${nombre}: ${v}`),
        `Ciudad: ${ciudad}`,
        "¿Me confirmas el precio y el tiempo de entrega?",
      ].join("\n"));
    });
  }

  /* ---------- encabezado: se esconde al bajar y vuelve a aparecer al subir ---------- */
  function iniciarCabeceraInteligente() {
    const c = cabecera();
    if (!c) return;
    let ultimo = scrollY, recorrido = 0, pendiente = false;
    const revisar = () => {
      pendiente = false;
      const y = scrollY, d = y - ultimo;
      ultimo = y;
      // Siempre visible cerca del inicio, con el buscador abierto o si se está usando con el teclado
      if (y < c.offsetHeight + 80 || c.classList.contains("buscando") || c.querySelector(":focus-visible")) {
        recorrido = 0; c.classList.remove("oculta"); return;
      }
      recorrido = d > 0 ? Math.max(0, recorrido) + d : Math.min(0, recorrido) + d;
      if (recorrido > 30) c.classList.add("oculta");        // bajando: se esconde
      else if (recorrido < -8) c.classList.remove("oculta"); // subiendo: aparece
    };
    addEventListener("scroll", () => { if (!pendiente) { pendiente = true; requestAnimationFrame(revisar); } }, { passive: true });
  }

  /* ---------- inicio: fila de categorías que se desliza ---------- */
  /* ---------- página de búsqueda (las dos colecciones) ---------- */
  async function iniciarBusquedaGlobal() {
    const raiz = $("#buscador-global");
    if (!raiz) return;
    const entrada = $("#q");
    const info = $("#buscar-info");
    const directorio = $("#sin-busqueda");
    entrada.value = new URLSearchParams(location.search).get("q") || "";
    let productos;
    try { productos = await cargarProductos(); } catch { return; }

    function pintar() {
      const q = entrada.value.trim();
      directorio.hidden = !!q;
      let total = 0;
      $$("[data-grupo]", raiz).forEach((g) => {
        const r = q ? buscar(productos.filter((p) => p.tipo === g.dataset.grupo), q) : [];
        total += r.length;
        $("[data-grilla]", g).innerHTML = r.slice(0, 48).map(tarjeta).join("");
        g.hidden = !r.length;
      });
      info.hidden = !q || total > 0;
      if (q && !total) info.innerHTML = `No encontramos joyas con “${esc(q)}”. <a href="${enlaceWA(`Hola, estoy buscando: ${q}`)}" target="_blank" rel="noopener">Pregúntanos por WhatsApp</a>`;
      history.replaceState(history.state, "", q ? `?q=${encodeURIComponent(q)}` : location.pathname);
    }
    entrada.addEventListener("input", demorar(pintar, 180));
    $(".buscador-grande", raiz).addEventListener("submit", (e) => { e.preventDefault(); pintar(); entrada.blur(); });
    pintar();
    if (!entrada.value && !lugarGuardado) entrada.focus();
  }

  /* ---------- ficha de producto ---------- */
  function iniciarFicha() {
    const datos = $("#producto-datos");
    if (!datos) return;
    const p = JSON.parse(datos.textContent);
    registrar([p]);
    let cantidad = 1;
    const span = $("#cantidad");
    $("#menos")?.addEventListener("click", () => { cantidad = Math.max(1, cantidad - 1); span.textContent = cantidad; });
    $("#mas")?.addEventListener("click", () => { cantidad++; span.textContent = cantidad; });
    const nota = () => $("#nota-joya")?.value || "";
    $("#pedir-wa")?.addEventListener("click", () => pedirProducto(p.id, cantidad, $(".compra .ciudad"), nota()));
    $("#agregar-carrito")?.addEventListener("click", () => agregar(p.id, cantidad, nota()));
    // "Volver": regresa a la página anterior del sitio (y a la joya que se tocó); si se llegó
    // desde fuera (Instagram, Google…), lleva a la categoría de la joya.
    $$("[data-volver]").forEach((a) => a.addEventListener("click", (e) => {
      let desdeElSitio = false;
      try { desdeElSitio = Boolean(document.referrer) && new URL(document.referrer).origin === location.origin; } catch { /* referrer inválido */ }
      if (desdeElSitio && history.length > 1) { e.preventDefault(); history.back(); }
    }));
    const principal = $("#foto-principal");
    $$(".galeria__miniaturas button").forEach((b) => b.addEventListener("click", () => {
      principal.src = b.dataset.src;
      $$(".galeria__miniaturas button").forEach((x) => x.setAttribute("aria-current", String(x === b)));
    }));
  }

  /* ---------- arranque ---------- */
  const estaticos = $("#productos-pagina");
  if (estaticos) registrar(JSON.parse(estaticos.textContent));
  iniciarCiudades();
  iniciarCarrito();
  iniciarBuscadorCabecera();
  centrarChipActual();
  iniciarCarruseles();
  iniciarCabeceraInteligente();
  iniciarFlotante();
  iniciarArma();
  iniciarGuiaTallas();
  iniciarFicha();
  if (lugarGuardado) scrollTo(0, lugarGuardado.y || 0); // primera aproximación, antes de cargar datos
  Promise.all([iniciarListado(), iniciarBusquedaGlobal(), document.fonts && document.fonts.ready])
    .catch(() => {})
    .then(() => requestAnimationFrame(restaurarLugar));
  // Si hay productos del pedido sin datos cargados (p. ej. en una página de contenido), se completan en segundo plano.
  if (carrito.some((it) => !registro.has(it.id))) cargarProductos().then(pintarCarrito).catch(() => {});
})();
