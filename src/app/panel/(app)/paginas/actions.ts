"use server";

/**
 * Páginas del constructor: crear, guardar el diseño, publicar/ocultar y borrar. Solo quien tiene el permiso «portada»
 * (administrador y diseñadora). Lo que llega del navegador pasa siempre por `sanearPagina`.
 */
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { categories, paginas } from "@/db/schema";
import { requirePermiso } from "@/lib/auth";
import { invalidarCache } from "@/lib/data-cache";
import { LEGACY_SYSTEM_REDIRECTS, resolveLegacyTaxonomy } from "@/lib/redirects";
import { getArticlesByCategory, getSlugPorRutaOriginal } from "@/lib/content";
import { rutaDeNota } from "@/lib/ruta-nota";
import type { NotaMini } from "@/components/pagina-vista";
import { rutaPagina, sanearPagina, SLUG_INICIO_SITIO, slugPagina } from "@/lib/paginas-bloques";
import { TAG_PAGINAS } from "@/lib/paginas";

export type ResultadoPagina = { ok: true; id?: string } | { ok: false; error: string };

// Direcciones del sitio que una página no puede tomar.
const RESERVADAS = new Set([
  "articulo", "asistente", "autor", "boletin", "buscar", "categoria", "contacto", "derechos-de-autor", "en", "en-vivo", "feeds", "observatorio",
  "paute-con-nosotros", "politica-de-cookies", "politica-de-ia", "politica-de-privacidad", "politica-editorial", "preguntas-frecuentes",
  "quienes-somos", "terminos-y-condiciones", "panel", "api", "vista-portada", "columna", "sitemap", "manifest", "robots",
]);

/**
 * ¿Puede una página tomar esta dirección? Admite `pagina` o `seccion/pagina`. El primer tramo no puede ser una ruta del sitio;
 * con un solo tramo tampoco el nombre de una sección; con dos, no puede ser la dirección de una nota del archivo (ganaría la nota).
 */
async function slugLibre(slug: string, excepto?: string): Promise<string | null> {
  if (!slug) return "Escriba una dirección (letras, números y guiones; «sección/página» si va dentro de una sección).";
  const [primero, segundo] = slug.split("/");
  // El nombre de una sección del sitio anterior solo está tomado como dirección SUELTA (`/mexico`); como primer tramo de «sección/página» es justo lo que se quiere.
  // «inicio» es la portada propia del sitio (no se sirve en /inicio): que la antigua /Inicio redirija a la portada no le impide guardarse.
  if (RESERVADAS.has(primero) || (!segundo && slug !== SLUG_INICIO_SITIO && resolveLegacyTaxonomy(`/${primero}`)) || LEGACY_SYSTEM_REDIRECTS[`/${slug}`]) return `La dirección «/${slug}» ya la usa el sitio. Elija otra.`;
  if (!segundo) {
    const [cat] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).limit(1);
    if (cat) return `«/${slug}» es el nombre de una sección. Póngale «/${slug}/nombre-de-la-pagina».`;
  } else if (await getSlugPorRutaOriginal(`/${slug}`).catch(() => null)) {
    return `«/${slug}» es la dirección de una nota del archivo. Elija otra.`;
  }
  const [otra] = await db.select({ id: paginas.id }).from(paginas).where(eq(paginas.slug, slug)).limit(1);
  if (otra && otra.id !== excepto) return `Ya hay una página en «/${slug}».`;
  return null;
}

function refrescar(slug?: string) {
  invalidarCache(TAG_PAGINAS);
  if (slug) revalidatePath(slug === SLUG_INICIO_SITIO ? "/" : `/${slug}`);
  revalidatePath("/panel/paginas");
}

/**
 * Crea una página en blanco (en borrador) y devuelve su id para abrir el constructor. Si cuelga de una sección, su dirección queda
 * `/{seccion}/{pagina}` (como las notas del sitio); si no, `/{pagina}`.
 */
export async function crearPagina(titulo: string, seccionId: string | null): Promise<ResultadoPagina> {
  const yo = await requirePermiso("paginas");
  const t = titulo.trim().slice(0, 160);
  if (!t) return { ok: false, error: "Escriba el nombre de la página." };
  let prefijo = "";
  if (seccionId) {
    const [cat] = await db.select({ slug: categories.slug }).from(categories).where(eq(categories.id, seccionId)).limit(1);
    if (!cat) return { ok: false, error: "Esa sección ya no existe." };
    prefijo = `${slugPagina(cat.slug)}/`;
  }
  const base = slugPagina(t) || "pagina";
  let slug = `${prefijo}${base}`;
  // Si la dirección está tomada, se le añade un número.
  for (let n = 2; (await slugLibre(slug)) && n < 50; n++) slug = `${prefijo}${base.slice(0, 74)}-${n}`;
  const error = await slugLibre(slug);
  if (error) return { ok: false, error };
  const [p] = await db
    .insert(paginas)
    .values({ titulo: t, slug, seccionId: seccionId || null, updatedBy: yo.id })
    .returning({ id: paginas.id });
  refrescar();
  return { ok: true, id: p.id };
}

/** Guarda título, dirección, descripción y el diseño. Si la página está publicada, el cambio se ve en el sitio. */
export async function guardarPagina(
  id: string,
  datos: { titulo: string; slug: string; descripcion: string; contenido: unknown },
): Promise<ResultadoPagina> {
  const yo = await requirePermiso("paginas");
  const titulo = datos.titulo.trim().slice(0, 160);
  if (!titulo) return { ok: false, error: "La página necesita un título." };
  const slug = rutaPagina(datos.slug);
  const error = await slugLibre(slug, id);
  if (error) return { ok: false, error };
  const [antes] = await db.select({ slug: paginas.slug }).from(paginas).where(eq(paginas.id, id)).limit(1);
  if (!antes) return { ok: false, error: "La página ya no existe." };
  await db
    .update(paginas)
    .set({ titulo, slug, descripcion: datos.descripcion.trim().slice(0, 400) || null, contenido: sanearPagina(datos.contenido), updatedBy: yo.id, updatedAt: new Date() })
    .where(eq(paginas.id, id));
  refrescar(slug);
  if (antes.slug !== slug) revalidatePath(`/${antes.slug}`);
  return { ok: true };
}

/**
 * La portada propia de una sección: una página «{seccion}/inicio» que se muestra arriba de las notas cuando se entra a la sección (cada sección tiene
 * a lo sumo una). Si ya existe, devuelve esa. Las demás páginas de la sección son páginas aparte (`/seccion/otra`) y solo se enlazan desde la sección.
 */
export async function crearInicioDeSeccion(seccionId: string): Promise<ResultadoPagina> {
  const yo = await requirePermiso("paginas");
  const [cat] = await db.select({ slug: categories.slug, name: categories.name }).from(categories).where(eq(categories.id, seccionId)).limit(1);
  if (!cat) return { ok: false, error: "Esa sección ya no existe." };
  const slug = `${slugPagina(cat.slug)}/inicio`;
  const [ya] = await db.select({ id: paginas.id }).from(paginas).where(eq(paginas.slug, slug)).limit(1);
  if (ya) return { ok: true, id: ya.id };
  const error = await slugLibre(slug);
  if (error) return { ok: false, error };
  const [p] = await db.insert(paginas).values({ titulo: `Portada de ${cat.name}`.slice(0, 160), slug, seccionId, updatedBy: yo.id }).returning({ id: paginas.id });
  refrescar();
  return { ok: true, id: p.id };
}

/** La portada propia del inicio del sitio («inicio»): se muestra arriba de las notas de la portada. Si ya existe, devuelve la misma. */
export async function crearInicioDelSitio(): Promise<ResultadoPagina> {
  const yo = await requirePermiso("paginas");
  const [ya] = await db.select({ id: paginas.id }).from(paginas).where(eq(paginas.slug, SLUG_INICIO_SITIO)).limit(1);
  if (ya) return { ok: true, id: ya.id };
  const [p] = await db.insert(paginas).values({ titulo: "Portada del inicio", slug: SLUG_INICIO_SITIO, updatedBy: yo.id }).returning({ id: paginas.id });
  refrescar();
  return { ok: true, id: p.id };
}

/** Duplica una página: copia su diseño en una página nueva, en borrador, en la misma sección y con una dirección libre («…-copia»). */
export async function duplicarPagina(id: string): Promise<ResultadoPagina> {
  const yo = await requirePermiso("paginas");
  const [p] = await db.select().from(paginas).where(eq(paginas.id, id)).limit(1);
  if (!p) return { ok: false, error: "La página ya no existe." };
  const tramos = p.slug.split("/");
  const prefijo = tramos.length > 1 ? `${tramos.slice(0, -1).join("/")}/` : "";
  const ultimo = tramos[tramos.length - 1].slice(0, 60);
  let slug = `${prefijo}${ultimo}-copia`;
  for (let n = 2; (await slugLibre(slug)) && n < 50; n++) slug = `${prefijo}${ultimo}-copia-${n}`;
  const error = await slugLibre(slug);
  if (error) return { ok: false, error };
  const [nueva] = await db
    .insert(paginas)
    .values({ titulo: `${p.titulo} (copia)`.slice(0, 160), slug, descripcion: p.descripcion, seccionId: p.seccionId, contenido: p.contenido, publicada: false, updatedBy: yo.id })
    .returning({ id: paginas.id });
  refrescar();
  return { ok: true, id: nueva.id };
}

/** Publica u oculta la página. */
export async function publicarPagina(id: string, publicada: boolean): Promise<ResultadoPagina> {
  const yo = await requirePermiso("paginas");
  const [p] = await db.update(paginas).set({ publicada, updatedBy: yo.id, updatedAt: new Date() }).where(eq(paginas.id, id)).returning({ slug: paginas.slug });
  if (!p) return { ok: false, error: "La página ya no existe." };
  refrescar(p.slug);
  return { ok: true };
}

/** Borra la página. */
export async function borrarPagina(id: string): Promise<ResultadoPagina> {
  await requirePermiso("paginas");
  const [p] = await db.delete(paginas).where(eq(paginas.id, id)).returning({ slug: paginas.slug });
  refrescar(p?.slug);
  return { ok: true };
}

/**
 * Notas de una sección para verlas dentro del constructor (los bloques «Notas de una sección» y, en la portada de una sección,
 * las notas que salen debajo). Solo lectura.
 */
export async function notasParaVista(seccion: string): Promise<NotaMini[]> {
  await requirePermiso("paginas");
  if (!/^[a-z0-9-]{1,100}$/.test(seccion)) return [];
  try {
    const l = await getArticlesByCategory(seccion);
    return l.items.slice(0, 24).map((a) => ({ slug: a.slug, href: rutaDeNota(a), title: a.title, excerpt: a.excerpt, coverImageUrl: a.coverImageUrl }));
  } catch {
    return [];
  }
}
