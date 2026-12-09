"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileText, Maximize2, Minus, Plus } from "lucide-react";

/**
 * Documento adjunto a una nota (botón «Documento» del editor): una tarjeta con su nombre, tipo y peso, el botón de descargar y, debajo,
 * el visor para leerlo sin salir de la nota.
 *  - PDF: pdf.js dibuja las páginas en el navegador. Se sirve desde /public/pdfjs (mismo origen: sin CSP ni terceros) y SOLO
 *    en las notas que traen un PDF, cuando el lector se acerca al visor. Cada página se dibuja al acercarse a ella.
 *  - Word, Excel y PowerPoint: el visor de Office en línea (necesita que el archivo sea público, como los del almacenamiento).
 *  - OpenDocument y ZIP: solo la tarjeta con la descarga.
 */

// Versión fija y compilación «legacy» (funciona también en Safari de iPhone viejos): un cambio de pdf.js no llega sin probarlo.
const PDFJS = "/pdfjs";
const VISOR_OFFICE = "https://view.officeapps.live.com/op";
const OFFICE = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx"]);
const NOMBRE_TIPO: Record<string, string> = {
  pdf: "PDF",
  doc: "Word",
  docx: "Word",
  xls: "Excel",
  xlsx: "Excel",
  ppt: "PowerPoint",
  pptx: "PowerPoint",
  odt: "Documento OpenDocument",
  ods: "Hoja OpenDocument",
  odp: "Presentación OpenDocument",
  zip: "ZIP",
};
// Ampliaciones del PDF (1 = ajustado al ancho del visor).
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];
// Densidad máxima con que se dibuja una página: más allá no se nota y gasta mucha memoria en el teléfono.
const DENSIDAD_MAX = 1.25;

/** Dirección del visor de Office para un archivo público (`embed` dentro de la nota, `view` a pantalla completa). */
export const urlVisorOffice = (src: string, modo: "embed" | "view") => `${VISOR_OFFICE}/${modo}.aspx?src=${encodeURIComponent(src)}`;

// Lo poco de pdf.js que se usa (se carga desde la CDN, sin sus tipos).
type Vista = { width: number; height: number };
type TareaDibujo = { promise: Promise<void>; cancel(): void };
type PaginaPdf = { getViewport(o: { scale: number }): Vista; render(o: { canvasContext: CanvasRenderingContext2D; viewport: Vista; transform?: number[] }): TareaDibujo };
type DocPdf = { numPages: number; getPage(n: number): Promise<PaginaPdf>; destroy(): Promise<void> };
type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string; workerPort: Worker | null };
  getDocument(o: Record<string, unknown>): { promise: Promise<DocPdf>; destroy(): Promise<void> };
};

let cargaPdfJs: Promise<PdfJs> | null = null;
// Carga pdf.js una sola vez por página (aunque la nota traiga varios PDF).
function cargarPdfJs(): Promise<PdfJs> {
  cargaPdfJs ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${PDFJS}/pdf.min.mjs`).then((m: PdfJs) => {
    m.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
    return m;
  });
  cargaPdfJs.catch(() => {
    cargaPdfJs = null;
  });
  return cargaPdfJs;
}

/** Llama a `alVer` una vez, cuando el elemento queda a `margen` de la pantalla. */
function useAlAcercarse<T extends Element>(alVer: () => void, margen: string, raiz?: Element | null) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return alVer();
    const io = new IntersectionObserver(
      (e) => {
        if (e.some((x) => x.isIntersecting)) {
          io.disconnect();
          alVer();
        }
      },
      { rootMargin: margen, root: raiz ?? null },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [alVer, margen, raiz]);
  return ref;
}

// Una página del PDF: un hueco con su proporción que se dibuja al acercarse (y se vuelve a dibujar si cambia el ancho o la ampliación).
function PaginaPdfVista({ doc, n, ancho, proporcion, raiz }: { doc: DocPdf; n: number; ancho: number; proporcion: number; raiz: Element | null }) {
  // Las primeras páginas se dibujan de una vez (sin esperar al detector de pantalla); las demás, al acercarse.
  const [visible, setVisible] = useState(n <= 3);
  const [fallo, setFallo] = useState("");
  const alVer = useCallback(() => setVisible(true), []);
  const caja = useAlAcercarse<HTMLDivElement>(alVer, "3000px 0px", raiz);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [alto, setAlto] = useState(Math.round(ancho * proporcion));
  const [listo, setListo] = useState(false);

  useEffect(() => {
    if (!visible || ancho <= 0) return;
    let vivo = true;
    let tarea: TareaDibujo | null = null;
    void (async () => {
      try {
        const pagina = await doc.getPage(n);
        if (!vivo) return;
        const base = pagina.getViewport({ scale: 1 });
        const vista = pagina.getViewport({ scale: ancho / base.width });
        const densidad = Math.min(window.devicePixelRatio || 1, DENSIDAD_MAX);
        const c = lienzo.current;
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return;
        c.width = Math.floor(vista.width * densidad);
        c.height = Math.floor(vista.height * densidad);
        setAlto(Math.round(vista.height));
        tarea = pagina.render({ canvasContext: ctx, viewport: vista, transform: densidad !== 1 ? [densidad, 0, 0, densidad, 0, 0] : undefined });
        await tarea.promise;
        if (vivo) setListo(true);
      } catch (e) {
        // Dibujo cancelado (cambió el ancho): no es un fallo. Otro error se muestra en la página y en la consola.
        if (vivo && (e as { name?: string })?.name !== "RenderingCancelledException") {
          console.error("Visor de PDF, página", n, e);
          setFallo(String((e as Error)?.message ?? e).slice(0, 140));
        }
      }
    })();
    return () => {
      vivo = false;
      tarea?.cancel();
    };
  }, [visible, doc, n, ancho]);

  return (
    <div ref={caja} data-pagina={n} className="lx-doc-pagina" style={{ width: ancho, height: alto }}>
      <canvas ref={lienzo} role="img" aria-label={`Página ${n}`} style={{ width: ancho, height: alto }} />
      {!listo && <span className="lx-doc-cargando-pagina" role={fallo ? "alert" : undefined}>{fallo ? `No se pudo dibujar la página ${n}: ${fallo}` : n}</span>}
    </div>
  );
}

// Visor de PDF: barra (página actual, ampliación, pantalla completa) y las páginas una debajo de otra, con desplazamiento propio.
function VisorPdf({ src, nombre, figura }: { src: string; nombre: string; figura: React.RefObject<HTMLElement | null> }) {
  const [estado, setEstado] = useState<"espera" | "cargando" | "listo" | "error">("espera");
  const empezar = useCallback(() => setEstado((e) => (e === "espera" ? "cargando" : e)), []);
  const zona = useAlAcercarse<HTMLDivElement>(empezar, "1600px 0px");
  const paginas = useRef<HTMLDivElement | null>(null);
  // El contenedor con desplazamiento también en el estado: las páginas lo usan como marco para saber cuándo se acercan.
  const [contenedor, setContenedor] = useState<HTMLDivElement | null>(null);
  const refPaginas = useCallback((el: HTMLDivElement | null) => {
    paginas.current = el;
    setContenedor(el);
  }, []);
  const [doc, setDoc] = useState<DocPdf | null>(null);
  const [proporcion, setProporcion] = useState(1.414);
  const [anchoCaja, setAnchoCaja] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [actual, setActual] = useState(1);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  // La barra solo aparece en el navegador (con el documento ya abierto), así que leerlo aquí no descuadra la hidratación.
  const [puedeCompleta] = useState(() => typeof document !== "undefined" && !!document.fullscreenEnabled);
  useEffect(() => {
    const cambio = () => setPantallaCompleta(document.fullscreenElement === figura.current && !!figura.current);
    document.addEventListener("fullscreenchange", cambio);
    return () => document.removeEventListener("fullscreenchange", cambio);
  }, [figura]);

  // Abre el documento cuando el visor se acerca a la pantalla. El documento se cierra solo al salir de la nota: cerrarlo al pasar a
  // «listo» (cuando cambia `estado`) dejaba a las páginas sin documento («this.messageHandler is null»).
  const abierto = useRef<DocPdf | null>(null);
  const carga = useRef<{ destroy(): Promise<void> } | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      if (abierto.current) void abierto.current.destroy();
      else if (carga.current) void carga.current.destroy();
    };
  }, []);
  useEffect(() => {
    if (estado !== "cargando") return;
    void (async () => {
      try {
        const m = await cargarPdfJs();
        const t = m.getDocument({ url: src, isEvalSupported: false, standardFontDataUrl: `${PDFJS}/standard_fonts/` });
        carga.current = t;
        // Si no abre en 25 s (conexión mala o archivo dañado) se muestra el aviso en vez de dejar el giro para siempre.
        const d = await Promise.race([t.promise, new Promise<never>((_, no) => setTimeout(() => no(new Error("tiempo")), 25_000))]);
        if (!vivo.current) return void d.destroy();
        abierto.current = d;
        // Los huecos de todas las páginas toman la proporción de la primera; cada una se corrige al dibujarse.
        const primera = (await d.getPage(1)).getViewport({ scale: 1 });
        if (!vivo.current) return;
        setProporcion(primera.height / primera.width);
        setDoc(d);
        setEstado("listo");
      } catch {
        if (vivo.current) setEstado("error");
      }
    })();
  }, [estado, src]);

  // Ancho disponible para las páginas (cambia al girar el teléfono o al pasar a pantalla completa).
  useEffect(() => {
    if (!contenedor || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setAnchoCaja(Math.max(0, Math.round(e.contentRect.width))));
    ro.observe(contenedor);
    return () => ro.disconnect();
  }, [contenedor]);

  // Página actual según el desplazamiento: la primera cuyo centro aún no se ha pasado.
  const marco = useRef(0);
  const alDesplazar = () => {
    cancelAnimationFrame(marco.current);
    marco.current = requestAnimationFrame(() => {
      const el = paginas.current;
      if (!el) return;
      const limite = el.scrollTop + el.clientHeight / 3;
      let n = 1;
      for (const p of Array.from(el.querySelectorAll<HTMLElement>("[data-pagina]"))) {
        if (p.offsetTop <= limite) n = Number(p.dataset.pagina);
        else break;
      }
      setActual(n);
    });
  };
  useEffect(() => () => cancelAnimationFrame(marco.current), []);

  const ancho = Math.max(0, Math.round(anchoCaja * zoom) - 2);
  const nivel = ZOOMS.indexOf(zoom);
  const alternarCompleta = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void figura.current?.requestFullscreen?.().catch(() => {});
  };

  return (
    <div ref={zona} className="lx-doc-visor">
      {estado === "listo" && doc && (
        <div className="lx-doc-barra" role="toolbar" aria-label={`Controles de ${nombre}`}>
          <span aria-live="polite">
            Página {actual} de {doc.numPages}
          </span>
          <span className="lx-doc-barra-grupo">
            <button type="button" onClick={() => setZoom(ZOOMS[Math.max(0, nivel - 1)])} disabled={nivel <= 0} aria-label="Alejar" title="Alejar">
              <Minus size={16} aria-hidden />
            </button>
            <button type="button" onClick={() => setZoom(1)} className="lx-doc-zoom" aria-label="Ajustar al ancho" title="Ajustar al ancho">
              {Math.round(zoom * 100)} %
            </button>
            <button type="button" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, nivel + 1)])} disabled={nivel >= ZOOMS.length - 1} aria-label="Acercar" title="Acercar">
              <Plus size={16} aria-hidden />
            </button>
            {puedeCompleta && (
              <button type="button" onClick={alternarCompleta} aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"} title={pantallaCompleta ? "Salir de pantalla completa" : "Pantalla completa"}>
                <Maximize2 size={16} aria-hidden />
              </button>
            )}
          </span>
        </div>
      )}
      <div ref={refPaginas} className="lx-doc-paginas" onScroll={alDesplazar} tabIndex={estado === "listo" ? 0 : -1} aria-label={estado === "listo" ? `Páginas de ${nombre}` : undefined}>
        {estado === "listo" && doc && ancho > 0
          ? Array.from({ length: doc.numPages }, (_, i) => <PaginaPdfVista key={i + 1} doc={doc} n={i + 1} ancho={ancho} proporcion={proporcion} raiz={contenedor} />)
          : estado === "error"
            ? <p className="lx-doc-aviso">No se pudo mostrar la vista previa. Puedes descargar el documento con el botón de arriba.</p>
            : <p className="lx-doc-aviso" aria-live="polite"><span className="lx-doc-giro" aria-hidden /> Cargando vista previa…</p>}
      </div>
    </div>
  );
}

/** Tarjeta del documento con su visor. `src` es el archivo; `descarga`, el mismo con `?download=` (lo entrega como descarga). */
export function DocumentoVisor({ src, descarga, nombre, ext, peso }: { src: string; descarga: string; nombre: string; ext: string; peso?: string }) {
  const figura = useRef<HTMLElement>(null);
  const tipo = ext.toLowerCase();
  const esPdf = tipo === "pdf";
  const esOffice = OFFICE.has(tipo);
  const abrir = esPdf ? src : esOffice ? urlVisorOffice(src, "view") : null;
  const detalle = [NOMBRE_TIPO[tipo] ?? tipo.toUpperCase(), peso].filter(Boolean).join(" · ");

  return (
    <figure ref={figura} className="lx-doc not-prose" aria-label={`Documento: ${nombre}`}>
      <div className="lx-doc-cabeza">
        <span className="lx-doc-icono" aria-hidden>
          <FileText size={22} />
          <small>{tipo.toUpperCase()}</small>
        </span>
        <span className="lx-doc-datos">
          <strong>{nombre}</strong>
          <small>{detalle}</small>
        </span>
        <span className="lx-doc-acciones">
          {abrir && (
            <a href={abrir} target="_blank" rel="noopener noreferrer" className="lx-doc-boton" title="Abrir en una pestaña nueva">
              <ExternalLink size={16} aria-hidden /> <span>Abrir</span>
            </a>
          )}
          <a href={descarga} className="lx-doc-boton lx-doc-boton-principal" download>
            <Download size={16} aria-hidden /> <span>Descargar</span>
          </a>
        </span>
      </div>
      {esPdf && <VisorPdf src={src} nombre={nombre} figura={figura} />}
      {esOffice && (
        <div className="lx-doc-visor">
          <iframe src={urlVisorOffice(src, "embed")} title={`Vista previa de ${nombre}`} loading="lazy" className="lx-doc-office" />
        </div>
      )}
    </figure>
  );
}
