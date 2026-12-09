import { DocumentoVisor } from "@/components/documento-visor";
import { InteractiveChart } from "@/components/interactive-chart";
import { decodeSpec } from "@/lib/chart-svg";
import { quitarPiesDeEjemplo } from "@/lib/embeds";
import { optimizarFotosDelCuerpo } from "@/lib/imagen-optimizada";

// Patrón de las figuras de gráfica que inserta el asistente en el cuerpo.
const CHART_FIGURE = /<figure\b[^>]*\bdata-chart="([\w-]+)"[^>]*>([\s\S]*?)<\/figure>/g;
// Documento adjunto (botón «Documento» del editor): `<div class="lx-documento"><a href="…?download=…">Descargar: Nombre (PDF · 1,2 MB)</a></div>`.
const DOCUMENTO = /<div class="lx-documento"[^>]*>\s*<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/div>/g;

// Texto plano de un fragmento de HTML ya saneado.
const textoPlano = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();

/**
 * Datos del documento de un enlace de descarga: el archivo (sin `?download=`), su extensión, el nombre y el peso que escribió el editor.
 * Solo los del almacenamiento del sitio (`/object/public/media/`); cualquier otro enlace se deja como enlace.
 */
export function datosDocumento(href: string, texto: string): { src: string; descarga: string; nombre: string; ext: string; peso?: string } | null {
  const descarga = href.replace(/&amp;/g, "&");
  let u: URL;
  try {
    u = new URL(descarga);
  } catch {
    return null;
  }
  const ext = /\.([a-z0-9]{2,5})$/i.exec(u.pathname)?.[1]?.toLowerCase();
  if (u.protocol !== "https:" || !ext || !u.pathname.includes("/storage/v1/object/public/media/")) return null;
  const archivo = u.searchParams.get("download");
  u.search = "";
  const m = /^Descargar:\s*([\s\S]*?)\s*\(([^()]*?)\s*·\s*([^()]*?)\)$/.exec(textoPlano(texto));
  const nombre = m?.[1] || archivo?.replace(/\.[^.]+$/, "") || "Documento";
  return { src: u.toString(), descarga, nombre, ext, peso: m?.[3] || undefined };
}

/**
 * Las tablas de las notas (precios por categoría, resultados de subastas…) son
 * más anchas que un teléfono. Cada una se envuelve en una caja que se desplaza
 * en horizontal (`.lx-table-wrap`, con tabindex para poder moverla con el
 * teclado) en vez de ensanchar la página. El HTML ya viene sanitizado: esto
 * solo añade marcado propio.
 */
function envolverTablas(html: string): string {
  return html
    .replace(/<table\b/gi, '<div class="lx-table-wrap" role="region" aria-label="Tabla" tabindex="0"><table')
    .replace(/<\/table>/gi, "</table></div>");
}

/**
 * Cuerpo de un artículo (HTML ya sanitizado). Las gráficas que inserta el
 * asistente llegan como <figure data-chart="…"> con una imagen estática de
 * respaldo; aquí se sustituyen por la gráfica interactiva. Si los datos no
 * son válidos se deja la imagen estática tal cual.
 */
/**
 * Notas anteriores traían «Fuentes consultadas» como encabezado + lista abierta. Se muestran igual que las nuevas:
 * en un desplegable que siempre llega cerrado.
 */
function fuentesDesplegables(html: string): string {
  return html.replace(/<h2[^>]*>\s*Fuentes consultadas\s*<\/h2>\s*(<ul>[\s\S]*?<\/ul>)/i, (_m, ul: string) => {
    const n = (ul.match(/<li/gi) ?? []).length;
    return `<details><summary>Fuentes consultadas (${n})</summary>${ul}</details>`;
  });
}

/**
 * Red de seguridad: si una nota se guardó con el marcador interno `[[GRAFICA <datos> | alt | fuente]]` sin convertirlo
 * (error ya corregido en el editor), aquí se convierte en la figura de la gráfica para que se dibuje igual.
 */
const MARCADOR_GRAFICA = /(?:<p[^>]*>\s*)?\[\[GRAFICA ([\w-]+) \| ([^|\]]*) \| ([^\]]*)\]\](?:\s*<\/p>)?/g;
// Convierte el marcador interno de gráfica, si quedó sin convertir, en la figura que se dibuja.
function marcadoresAGraficas(html: string): string {
  return html.replace(MARCADOR_GRAFICA, (marca, datos: string, _alt: string, fuente: string) =>
    decodeSpec(datos) ? `<figure class="lx-chart" data-chart="${datos}"><figcaption>${fuente}</figcaption></figure>` : marca,
  );
}

/**
 * Las publicaciones de redes traen su alto en el atributo `height`, pero el estilo de los textos pone `height: auto` a todo iframe y quedaban en
 * 150 px, cortadas. Aquí el alto pasa a estilo en línea; las que avisan cuánto miden (`EmbedAltura`) lo ajustan después.
 */
export function altoDeRedes(html: string): string {
  return html.replace(/(<figure[^>]*\blx-embed-social\b[^>]*>\s*<iframe\b)([^>]*?\sheight="(\d{2,4})")/g, (_m, inicio: string, resto: string, alto: string) => `${inicio} style="height:${alto}px"${resto}`);
}

// Cuerpo de una nota: HTML ya saneado, con tablas desplazables, fuentes plegables y gráficas interactivas.
/**
 * Una columna suele abrir con la firma en su propio párrafo («Por José de Silvestri, gerente técnico de …»): ese párrafo no lleva la capitular,
 * se la deja al siguiente. Se reconoce por empezar con «Por » y ser corto.
 */
export function marcarFirma(html: string): string {
  const m = /^\s*<p>(Por\s[^<]{3,160})<\/p>(?=\s*<p)/.exec(html);
  return m ? html.replace("<p>", '<p class="firma-nota">') : html;
}

export function ArticleBody({ html: crudo, className }: { html: string; className?: string }) {
  const html = optimizarFotosDelCuerpo(marcarFirma(envolverTablas(fuentesDesplegables(marcadoresAGraficas(altoDeRedes(quitarPiesDeEjemplo(crudo)))))));
  // Gráficas interactivas y documentos con visor, en el orden en que aparecen; el resto del HTML va tal cual entre ellos.
  const piezas: { inicio: number; fin: number; nodo: (key: number) => React.ReactNode }[] = [];
  for (const m of html.matchAll(CHART_FIGURE)) {
    const spec = decodeSpec(m[1]);
    if (!spec) continue;
    const caption = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(m[2])?.[1];
    piezas.push({ inicio: m.index!, fin: m.index! + m[0].length, nodo: (key) => <InteractiveChart key={key} spec={spec} caption={caption} /> });
  }
  for (const m of html.matchAll(DOCUMENTO)) {
    const d = datosDocumento(m[1], m[2]);
    if (d) piezas.push({ inicio: m.index!, fin: m.index! + m[0].length, nodo: (key) => <DocumentoVisor key={key} {...d} /> });
  }
  piezas.sort((a, b) => a.inicio - b.inicio);
  const parts: React.ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const p of piezas) {
    if (p.inicio < last) continue;
    if (p.inicio > last) parts.push(<div key={k++} className="contents" dangerouslySetInnerHTML={{ __html: html.slice(last, p.inicio) }} />);
    parts.push(p.nodo(k++));
    last = p.fin;
  }
  if (!parts.length) return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
  if (last < html.length) parts.push(<div key={k++} className="contents" dangerouslySetInnerHTML={{ __html: html.slice(last) }} />);
  return <div className={className}>{parts}</div>;
}
