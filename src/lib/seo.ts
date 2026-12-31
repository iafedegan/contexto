/**
 * SEO técnico — corrige explícitamente los hallazgos del diagnóstico:
 *  - datos estructurados NewsArticle (JSON-LD), hoy ausentes
 *  - metadatos por artículo derivados del contenido, sin keyword stuffing
 *  - canonical siempre presente
 */
import type { Metadata } from "next";
import { siteUrl } from "./utils";
import { SITE_NAME } from "./theme";
import { rutaDeNota } from "@/lib/ruta-nota";

// El logo del NewsArticle/Organization apuntaba a /logo-512.png, un archivo
// que nunca existió en public/ (404): Google Rich Results marcaba el schema
// como inválido en cada nota. Es el mismo logo que usa el resto del sitio, en PNG
// de 512 px (el JSON-LD pide un raster de al menos 112 px; se genera con scripts/generar-logo.ts).
const ORG_LOGO = siteUrl("/logo/contexto-ganadero-logo-v3-512.png");

// Campos de una nota que necesitan los metadatos.
type ArticleLike = {
  slug: string;
  title: string;
  excerpt: string;
  metaTitle?: string | null;
  metaDescription?: string | null;
  coverImageUrl?: string | null;
  publishedAt?: Date | string | null;
  updatedAt?: Date | string | null;
  authorName?: string | null;
  authorSlug?: string | null;
  coverImageAlt?: string | null;
  /** Dirección original del sitio anterior, si la nota viene de allí. */
  legacyPath?: string | null;
  /** HTML del cuerpo: solo para contar palabras (wordCount). */
  body?: string | null;
  categoryName?: string | null;
  tags?: string[];
};

/** Trunca a longitud de meta description sin cortar palabras. */
function clampDescription(text: string, max = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, clean.lastIndexOf(" ", max)).trimEnd() + "…";
}

// Compara textos sin mayúsculas, espacios repetidos ni el punto final.
const comparable = (t?: string | null) => (t ?? "").replace(/\s+/g, " ").trim().replace(/[.…:;\s]+$/, "").toLowerCase();

/** ¿El texto repite el titular? (resúmenes del archivo que son el mismo título: no se muestran dos veces). */
export const repiteTitular = (texto: string | null | undefined, titulo: string) => comparable(texto) === comparable(titulo);

const ENTIDADES: Record<string, string> = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…" };

/** Texto del comienzo del cuerpo, sin etiquetas, entidades ni los «(Lea: …)» que enlazan a otras notas. */
export function textoInicialDelCuerpo(html: string, max = 600): string {
  return html
    .slice(0, 6000)
    .replace(/<(script|style|figure|figcaption|table|blockquote)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTIDADES[e.toLowerCase()] ?? m),
    )
    .replace(/\(\s*(lea|lea también|le puede interesar|vea|ver|también le puede interesar)\s*:[^)]*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Descripción para buscadores y redes. En ~40.000 notas del archivo la metadescripción es el mismo titular (así venían del sitio anterior):
 * Google mostraba el título repetido o inventaba un fragmento. Se usa la primera que diga algo distinto del titular: la metadescripción, el
 * resumen y, si tampoco, el comienzo del cuerpo.
 */
export function descripcionDeNota(a: Pick<ArticleLike, "title" | "metaTitle" | "metaDescription" | "excerpt" | "body">): string {
  const titulos = new Set([comparable(a.title), comparable(a.metaTitle)]);
  for (const c of [a.metaDescription, a.excerpt, a.body ? textoInicialDelCuerpo(a.body) : ""]) {
    const t = (c ?? "").replace(/\s+/g, " ").trim();
    if (t.length >= 20 && !titulos.has(comparable(t))) return clampDescription(t);
  }
  return clampDescription(a.metaDescription?.trim() || a.excerpt || a.title);
}

// Metadatos de una nota: título, descripción, canónica, Open Graph y Twitter, derivados del titular y el resumen.
export function articleMetadata(a: ArticleLike): Metadata {
  const url = siteUrl(rutaDeNota(a));
  const title = a.metaTitle?.trim() || a.title;
  // Fuente de la descripción: la metadescripción o el resumen editorial (nunca una lista de términos ni el titular repetido).
  const description = descripcionDeNota(a);

  return {
    title,
    description,
    alternates: { canonical: url },
    // Vista ampliada de la imagen y fragmentos sin tope: requisito para Discover y los resultados enriquecidos.
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    openGraph: {
      type: "article",
      url,
      title,
      description,
      siteName: SITE_NAME,
      publishedTime: toIso(a.publishedAt),
      modifiedTime: toIso(a.updatedAt),
      // La versión liviana para compartir (1200 × 630, JPEG): WhatsApp no muestra la vista previa con imágenes de más de ~600 KB.
      images: a.coverImageUrl ? [{ url: imagenParaCompartir(a.coverImageUrl), width: 1200, height: 630, type: "image/jpeg", alt: a.coverImageAlt ?? a.title }] : undefined,
      authors: a.authorName ? [a.authorName] : undefined,
      section: a.categoryName ?? undefined,
      tags: a.tags,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: a.coverImageUrl ? [imagenParaCompartir(a.coverImageUrl)] : undefined,
    },
  };
}

/** Portada en versión para compartir (ver app/og-imagen): recortada a 1200 × 630 y en JPEG liviano. */
export function imagenParaCompartir(portada: string): string {
  // `v` cambia cuando cambia cómo se arma la imagen: la versión anterior quedó guardada un año en la caché de la red (y en WhatsApp).
  return siteUrl(`/og-imagen?v=2&u=${encodeURIComponent(abs(portada))}`);
}

/** ¿La firma es la del propio medio (y no la de una persona)? */
export const esFirmaDelMedio = (nombre: string) => /contexto\s*ganadero|^\s*redacci[oó]n\b|^\s*equipo\b/i.test(nombre);

/** JSON-LD NewsArticle — verificable en Rich Results Test. */
export function newsArticleJsonLd(a: ArticleLike) {
  const url = siteUrl(rutaDeNota(a));
  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    headline: (a.metaTitle?.trim() || a.title).slice(0, 110),
    description: descripcionDeNota(a),
    // La original y la versión de 1200 × 630 con sus medidas: Google pide al menos 1200 px de ancho para los resultados enriquecidos y Discover.
    image: a.coverImageUrl
      ? [
          { "@type": "ImageObject", url: abs(a.coverImageUrl), caption: a.coverImageAlt ?? a.title },
          { "@type": "ImageObject", url: imagenParaCompartir(a.coverImageUrl), width: 1200, height: 630, caption: a.coverImageAlt ?? a.title },
        ]
      : undefined,
    inLanguage: "es-CO",
    isAccessibleForFree: true,
    ...(a.body ? { wordCount: a.body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length } : {}),
    datePublished: toIso(a.publishedAt),
    dateModified: toIso(a.updatedAt) ?? toIso(a.publishedAt),
    articleSection: a.categoryName ?? undefined,
    keywords: a.tags?.length ? a.tags.join(", ") : undefined,
    // La firma enlaza a su página de autor: señal de autoría (E-E-A-T) verificable por Google.
    // Las notas firmadas «CONtexto ganadero» o «Redacción» son del medio, no de una persona: van como organización.
    author: a.authorName && !esFirmaDelMedio(a.authorName)
      ? { "@type": "Person", name: a.authorName, ...(a.authorSlug ? { url: siteUrl(`/autor/${a.authorSlug}`) } : {}) }
      : { "@type": "Organization", name: SITE_NAME, url: siteUrl("/") },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: siteUrl("/"),
      logo: { "@type": "ImageObject", url: ORG_LOGO },
    },
  };
}

// Datos estructurados (JSON-LD) de la organización editora.
export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    name: SITE_NAME,
    url: siteUrl("/"),
    logo: ORG_LOGO,
    diversityPolicy: siteUrl("/politica-editorial"),
    knowsAbout: ["ganadería", "sector agropecuario", "Colombia", "precios del ganado"],
  };
}

// Datos estructurados (JSON-LD) de la ruta de migas de pan.
export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: siteUrl(it.path),
    })),
  };
}

/** Google exige URLs absolutas en imágenes y enlaces del JSON-LD. */
function abs(u: string): string {
  return u.startsWith("/") ? siteUrl(u) : u;
}

// Convierte una fecha (objeto o texto) a formato ISO; undefined si no hay.
function toIso(d?: Date | string | null): string | undefined {
  if (!d) return undefined;
  return (typeof d === "string" ? new Date(d) : d).toISOString();
}

/**
 * Listado de sección: `CollectionPage` + `ItemList`.
 *
 * Google necesita saber que una página de sección es un LISTADO, no un
 * artículo: con esto puede mostrar el conjunto en resultados enriquecidos y
 * entiende la jerarquía portada → sección → nota.
 */
export function collectionJsonLd(input: {
  name: string;
  description?: string | null;
  path: string;
  /** `legacyPath` y `categorySlug` van siempre: sin ellos la lista apunta a `/articulo/…`, que redirige, y Google lo cuenta como otra dirección. */
  items: Array<{ title: string; slug: string; legacyPath: string | null | undefined; categorySlug: string | null | undefined }>;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    url: siteUrl(input.path),
    isPartOf: { "@type": "WebSite", name: SITE_NAME, url: siteUrl("/") },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: input.items.length,
      itemListElement: input.items.map((a, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: siteUrl(rutaDeNota(a)),
        name: a.title,
      })),
    },
  };
}

/** Página de firma: `ProfilePage` + `Person`, con sus notas como creaciones. */
export function authorJsonLd(input: {
  name: string;
  bio?: string | null;
  slug: string;
  /** `legacyPath` y `categorySlug` van siempre: sin ellos la lista apunta a `/articulo/…`, que redirige, y Google lo cuenta como otra dirección. */
  items: Array<{ title: string; slug: string; legacyPath: string | null | undefined; categorySlug: string | null | undefined }>;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    mainEntity: {
      "@type": "Person",
      name: input.name,
      ...(input.bio ? { description: input.bio } : {}),
      url: siteUrl(`/autor/${input.slug}`),
      worksFor: { "@type": "NewsMediaOrganization", name: SITE_NAME, url: siteUrl("/") },
    },
    hasPart: input.items.slice(0, 20).map((a) => ({
      "@type": "NewsArticle",
      headline: a.title,
      url: siteUrl(rutaDeNota(a)),
    })),
  };
}
