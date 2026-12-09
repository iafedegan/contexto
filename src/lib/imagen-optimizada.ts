/**
 * Dirección de la versión optimizada de una imagen (`/_next/image`, WebP redimensionado y guardado 31 días en la red de Vercel) en
 * lugar de su original en Supabase Storage. La usa la lectura sin conexión (/api/offline): bajar el original de cada portada
 * (PNG de 2-3 MB) desde cada teléfono era casi todo el «cached egress» de Supabase.
 */

/** Ancho que se descarga para leer sin conexión: uno de `images.deviceSizes` (next.config.ts), así que ya existe en la caché de Vercel. */
export const ANCHO_SIN_CONEXION = 640;
/** Calidad por defecto de next/image (una de `images.qualities`). */
const CALIDAD = 75;
/**
 * Calidad en pantallas grandes (también una de `images.qualities`): a 1200-1920 px la de 75 se ve pixelada, sobre todo en infografías con
 * letra menuda. En el celular se queda en 75: ahí no se nota y pesa casi la mitad.
 */
export const CALIDAD_ESCRITORIO = 90;

/** `/_next/image?url=…&w=…&q=…`, igual que la arma el cargador por defecto de next/image; `null` si la dirección no sirve. */
export function urlImagenOptimizada(src: string, ancho: number = ANCHO_SIN_CONEXION, calidad: number = CALIDAD): string | null {
  const s = src.trim();
  if (!s || /\.svg(\?|$)/i.test(s)) return null;
  const valida = s.startsWith("/") ? !s.startsWith("//") : /^https:\/\//i.test(s);
  if (!valida) return null;
  return `/_next/image?url=${encodeURIComponent(s)}&w=${ancho}&q=${calidad}`;
}

/** Las entradas de un `srcSet` que no pasan de `max` píxeles de ancho (para dar al celular una foto más liviana). */
export function srcSetHasta(srcSet: string | undefined, max: number): string {
  return (srcSet ?? "")
    .split(/,\s+(?=\S+\s+\d+w)/)
    .filter((e) => Number(/\s(\d+)w\s*$/.exec(e)?.[1] ?? Infinity) <= max)
    .join(", ");
}

/** Orígenes que el optimizador acepta (`images.remotePatterns` de next.config.ts): una foto de otro sitio se deja tal cual. */
const ORIGENES_OPTIMIZABLES = /^https:\/\/([a-z0-9-]+\.)*(supabase\.co|contextoganadero\.com)\/|^https:\/\/a\.storyblok\.com\//i;
/** Ancho de lectura del cuerpo de la nota en pantallas grandes. */
const SIZES_CUERPO = "(min-width: 800px) 720px, 100vw";
/** Desde este ancho de pantalla el cuerpo mide 720 px y las fotos se piden en 1200 o 1920 px con `CALIDAD_ESCRITORIO`. */
const ESCRITORIO_CUERPO = "(min-width: 800px)";

/**
 * Fotos dentro del texto de una nota: se piden al optimizador (WebP del ancho de la pantalla, guardado en la red) en vez del original,
 * que puede pesar 2-3 MB, y cargan en diferido (`loading="lazy"`), cuando quien lee se acerca. Las que vienen de otro sitio, los SVG y los
 * GIF (pueden ser animados) se dejan como están. Una que ya traiga `srcset` o `loading` respeta lo que traiga.
 */
export function optimizarFotosDelCuerpo(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    let t = tag;
    const src = /\ssrc="([^"]+)"/i.exec(t)?.[1]?.replace(/&amp;/g, "&");
    let escritorio = "";
    if (src && ORIGENES_OPTIMIZABLES.test(src) && !/\.(svg|gif)(\?|$)/i.test(src) && !/\ssrcset=/i.test(t)) {
      const u = (w: number, q?: number) => (urlImagenOptimizada(src, w, q) ?? src).replace(/&/g, "&amp;");
      t = t.replace(/\ssrc="[^"]+"/i, ` src="${u(828)}" srcset="${u(640)} 640w, ${u(828)} 828w, ${u(1200)} 1200w" sizes="${SIZES_CUERPO}"`);
      escritorio = `<source media="${ESCRITORIO_CUERPO}" srcset="${u(1200, CALIDAD_ESCRITORIO)} 1200w, ${u(1920, CALIDAD_ESCRITORIO)} 1920w" sizes="720px">`;
    }
    if (!/\sloading=/i.test(t)) t = t.replace(/^<img\b/i, '<img loading="lazy" decoding="async"');
    // En pantallas grandes la elige <source> (más nítida); en el celular, el <img> de siempre. `display: contents` (globals.css) deja el
    // <img> como si no estuviera envuelto, así los estilos de las figuras no cambian.
    return escritorio ? `<picture class="foto-cuerpo">${escritorio}${t}</picture>` : t;
  });
}
