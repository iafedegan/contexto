/**
 * Fotos y videos del cuerpo manejados con el ratón: se arrastran a cualquier renglón del texto (y a un lado u otro) y se agrandan
 * o achican desde la esquina inferior derecha. También garantiza que siempre quede un renglón donde escribir antes y después.
 */
const MEDIOS = "img, video, iframe";
const esBloque = (n: Element | null) => !!n && n.tagName === "FIGURE";
const esMovible = (f: Element) => !!f.querySelector(MEDIOS) && !f.classList.contains("lx-chart");
const ESQUINA = 28;

const aUnLado = (n: Element | null) => esBloque(n) && /(^| )(img|lx-embed)-(izq|der)( |$)/.test(n!.className);

function renglon(doc: Document) {
  const p = doc.createElement("p");
  p.appendChild(doc.createElement("br"));
  return p;
}

/** Saca las figuras metidas dentro de otra cosa y deja un párrafo donde escribir antes y después de cada una. */
export function normalizarBloques(raiz: HTMLElement) {
  raiz.querySelectorAll("figure").forEach((f) => {
    if (f.parentElement === raiz || f.closest("table, li, blockquote, details")) return;
    let arriba: Element = f;
    while (arriba.parentElement && arriba.parentElement !== raiz) arriba = arriba.parentElement;
    arriba.after(f);
    // La caja que la envolvía se quita si quedó sin nada.
    if (!arriba.querySelector(`${MEDIOS}, figure, table`) && !(arriba.textContent ?? "").trim()) arriba.remove();
  });
  for (const f of Array.from(raiz.children).filter(esBloque)) {
    if (esMovible(f)) f.setAttribute("contenteditable", "false");
    // Dos que van a un lado quedan seguidas (en la misma fila): no se mete un renglón entre ellas.
    const pareja = aUnLado(f) && aUnLado(f.previousElementSibling);
    if (!f.previousElementSibling || (esBloque(f.previousElementSibling) && !pareja)) f.before(renglon(raiz.ownerDocument));
    if (!f.nextElementSibling) f.after(renglon(raiz.ownerDocument));
  }
}

function ponerLado(f: HTMLElement, lado: "izq" | "centro" | "der") {
  const prefijo = f.classList.contains("lx-embed") ? "lx-embed-" : "img-";
  f.classList.remove(`${prefijo}izq`, `${prefijo}der`);
  if (lado === "centro") return;
  f.classList.add(`${prefijo}${lado}`);
  // A un lado (con el texto alrededor) ocupa a lo sumo parte del renglón. Las publicaciones incrustadas conservan su ancho.
  if ((prefijo === "img-" || f.querySelector("video")) && (!f.style.width || parseFloat(f.style.width) > 70)) f.style.width = "45%";
}

/** La foto o el video junto al que se está soltando (a la misma altura, a su izquierda o derecha). */
function vecinaDe(raiz: HTMLElement, f: HTMLElement, x: number, y: number) {
  for (const h of Array.from(raiz.children) as HTMLElement[]) {
    if (h === f || !esBloque(h) || !esMovible(h)) continue;
    const r = h.getBoundingClientRect();
    if (y > r.top && y < r.bottom && (x < r.left || x > r.right)) return { figura: h, despues: x > r.right, r };
  }
  return null;
}

/** Pone las dos en la misma fila, parejas por arriba; si juntas no caben, cada una toma casi la mitad. */
function emparejar(raiz: HTMLElement, f: HTMLElement, vecina: HTMLElement, despues: boolean) {
  const pct = (n: HTMLElement) => (n.getBoundingClientRect().width / raiz.clientWidth) * 100;
  if (pct(f) + pct(vecina) > 94) for (const n of [f, vecina]) n.style.width = "47%";
  if (despues) vecina.after(f);
  else vecina.before(f);
  for (const n of [vecina, f]) ponerLado(n, "izq");
}

/** Dónde caería lo que se arrastra: antes de un bloque, o partiendo un párrafo en la palabra que está bajo el puntero. */
function destinoEn(raiz: HTMLElement, f: HTMLElement, x: number, y: number) {
  const bloques = Array.from(raiz.children).filter((h) => h !== f) as HTMLElement[];
  const bajo = bloques.find((h) => y < h.getBoundingClientRect().bottom);
  if (!bajo) return { bloque: null as HTMLElement | null, corte: null as Range | null, linea: bloques.at(-1)?.getBoundingClientRect().bottom ?? raiz.getBoundingClientRect().top };
  const r = bajo.getBoundingClientRect();
  if (bajo.tagName === "P" && y > r.top && (bajo.textContent ?? "").trim()) {
    const doc = raiz.ownerDocument;
    const caja = raiz.getBoundingClientRect();
    // Se mira el renglón, no la columna: así soltar a un costado no cambia la altura elegida.
    const punto = doc.caretRangeFromPoint?.(Math.min(Math.max(x, r.left + 2), Math.min(r.right, caja.right) - 2), y);
    const nodo = punto?.startContainer;
    if (punto && nodo && nodo.nodeType === 3 && bajo.contains(nodo)) {
      const texto = nodo.textContent ?? "";
      let i = punto.startOffset;
      while (i > 0 && !/\s/.test(texto[i - 1])) i--;
      const antes = doc.createRange();
      antes.setStart(bajo, 0);
      antes.setEnd(nodo, i);
      if (antes.toString().trim()) {
        const corte = doc.createRange();
        corte.setStart(nodo, i);
        corte.setEnd(bajo, bajo.childNodes.length);
        return { bloque: bajo, corte, linea: corte.getClientRects()[0]?.top ?? y };
      }
      return { bloque: bajo, corte: null, linea: r.top };
    }
  }
  const despues = y > r.top + r.height / 2;
  const bloque = despues ? (bloques[bloques.indexOf(bajo) + 1] ?? null) : bajo;
  return { bloque, corte: null, linea: despues ? r.bottom : r.top };
}

/** Vuelve a unir el párrafo que se partió para meter la figura (el de arriba no cierra frase y el de abajo sigue en minúscula). */
function reunirParrafo(f: HTMLElement) {
  const a = f.previousElementSibling;
  const b = f.nextElementSibling;
  if (a?.tagName !== "P" || b?.tagName !== "P") return;
  const antes = (a.textContent ?? "").trimEnd();
  if (!antes || /[.!?:…"”»]$/.test(antes) || !/^\s*[a-záéíóúñü]/.test(b.textContent ?? "")) return;
  if (!/\s$/.test(a.textContent ?? "")) a.append(" ");
  a.append(...b.childNodes);
  b.remove();
}

export function activarBloques(raiz: HTMLElement, alCambiar: () => void): () => void {
  const figuraDe = (n: EventTarget | null) => {
    const f = (n as Element | null)?.closest?.("figure") as HTMLElement | null;
    return f && f.parentElement === raiz && esMovible(f) ? f : null;
  };
  const enEsquina = (f: HTMLElement, e: PointerEvent) => {
    const r = f.getBoundingClientRect();
    return e.clientX > r.right - ESQUINA && e.clientY > r.bottom - ESQUINA;
  };

  const alBajar = (e: PointerEvent) => {
    const f = figuraDe(e.target);
    if (!f || e.button !== 0 || (e.target as Element).closest("figcaption")) return;
    e.preventDefault();
    const redimensiona = enEsquina(f, e);
    const inicio = { x: e.clientX, y: e.clientY, ancho: f.getBoundingClientRect().width };
    let movido = false;
    let guia: HTMLElement | null = null;
    const alMover = (m: PointerEvent) => {
      if (!movido && Math.hypot(m.clientX - inicio.x, m.clientY - inicio.y) < 6) return;
      movido = true;
      if (redimensiona) {
        const pct = Math.round(Math.min(100, Math.max(20, ((inicio.ancho + m.clientX - inicio.x) / raiz.clientWidth) * 100)));
        if (pct >= 100) f.style.removeProperty("width");
        else f.style.width = `${pct}%`;
      } else {
        if (!guia) reunirParrafo(f);
        f.style.opacity = "0.5";
        raiz.style.cursor = "grabbing";
        if (!guia) {
          guia = raiz.ownerDocument.createElement("div");
          guia.style.cssText = "position:fixed;height:3px;border-radius:2px;background:#15803d;z-index:9999;pointer-events:none";
          raiz.ownerDocument.body.appendChild(guia);
        }
        // La guía marca el renglón y el lado donde quedará.
        const caja = raiz.getBoundingClientRect();
        const tercio = (m.clientX - caja.left) / caja.width;
        const ancho = caja.width * 0.45;
        const vecina = vecinaDe(raiz, f, m.clientX, m.clientY);
        if (vecina) {
          // Guía vertical: quedará al lado de esa foto o video.
          guia.style.top = `${vecina.r.top}px`;
          guia.style.height = `${vecina.r.height}px`;
          guia.style.width = "3px";
          guia.style.left = `${vecina.despues ? vecina.r.right + 6 : vecina.r.left - 9}px`;
          return;
        }
        guia.style.height = "3px";
        guia.style.top = `${destinoEn(raiz, f, m.clientX, m.clientY).linea - 1}px`;
        guia.style.width = `${ancho}px`;
        guia.style.left = `${tercio < 0.33 ? caja.left : tercio > 0.67 ? caja.right - ancho : caja.left + (caja.width - ancho) / 2}px`;
      }
    };
    const alSoltar = (s: PointerEvent) => {
      window.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerup", alSoltar);
      guia?.remove();
      f.style.removeProperty("opacity");
      raiz.style.removeProperty("cursor");
      if (!movido) return;
      if (!redimensiona) {
        const vecina = vecinaDe(raiz, f, s.clientX, s.clientY);
        if (vecina) emparejar(raiz, f, vecina.figura, vecina.despues);
        else {
          const { bloque, corte } = destinoEn(raiz, f, s.clientX, s.clientY);
          if (bloque && corte) {
            // El párrafo se parte en esa palabra y la foto o el video queda en medio.
            const resto = bloque.cloneNode(false) as HTMLElement;
            resto.appendChild(corte.extractContents());
            bloque.after(f, resto);
          } else if (bloque) bloque.before(f);
          else raiz.appendChild(f);
          const r = raiz.getBoundingClientRect();
          const x = (s.clientX - r.left) / r.width;
          ponerLado(f, x < 0.33 ? "izq" : x > 0.67 ? "der" : "centro");
        }
      }
      if (!f.getAttribute("style")) f.removeAttribute("style");
      normalizarBloques(raiz);
      alCambiar();
    };
    window.addEventListener("pointermove", alMover);
    window.addEventListener("pointerup", alSoltar);
  };

  const alPasar = (e: PointerEvent) => {
    const f = figuraDe(e.target);
    if (f) f.style.cursor = enEsquina(f, e) ? "nwse-resize" : "grab";
  };

  // El cursor es solo de pantalla: se quita antes de que el editor lea el contenido.
  const alSalir = (e: PointerEvent) => {
    const f = figuraDe(e.target);
    if (!f) return;
    f.style.removeProperty("cursor");
    if (!f.getAttribute("style")) f.removeAttribute("style");
  };

  raiz.addEventListener("pointerdown", alBajar);
  raiz.addEventListener("pointermove", alPasar);
  raiz.addEventListener("pointerout", alSalir);
  return () => {
    raiz.removeEventListener("pointerdown", alBajar);
    raiz.removeEventListener("pointermove", alPasar);
    raiz.removeEventListener("pointerout", alSalir);
  };
}
