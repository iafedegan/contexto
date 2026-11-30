"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { articles, authors, mediaAssets, redirects, users } from "@/db/schema";
import { revalidarNotas } from "@/lib/article-ops";
import { requireRole } from "@/lib/auth";
import { crearFirma, PREFIJO_BORRADA } from "@/lib/user-authors";
import { invalidarCache, TAG_CONTENIDO } from "@/lib/data-cache";

type Resultado = { ok: true; message?: string } | { ok: false; message: string };

const refrescar = () => {
  revalidatePath("/panel/comentaristas");
  revalidatePath("/panel/articulos", "layout");
};

/** Solo un administrador maneja las firmas. */
const admin = () => requireRole("administrador");

/** Crea una firma (comentarista o autor sin cuenta) con su biografía y su foto de la biblioteca; si ya existe una con ese nombre no la duplica ni la cambia. */
export async function crearComentarista(datos: { nombre: string; bio?: string; fotoId?: string | null }): Promise<Resultado> {
  await admin();
  let foto: string | null = null;
  if (datos?.fotoId) {
    const [f] = await db.select({ url: mediaAssets.url, kind: mediaAssets.kind }).from(mediaAssets).where(eq(mediaAssets.id, String(datos.fotoId))).limit(1);
    if (!f || f.kind !== "imagen") return { ok: false, message: "Elige una imagen de la biblioteca." };
    foto = f.url;
  }
  const r = await crearFirma(String(datos?.nombre ?? ""));
  if (!r.ok) return { ok: false, message: r.message };
  if (!r.creada) return { ok: false, message: `Ya existe «${r.name}». Búscalo en la lista para editarlo.` };
  const bio = String(datos.bio ?? "").trim().slice(0, 600);
  if (bio || foto) await db.update(authors).set({ bio: bio || null, avatarUrl: foto }).where(eq(authors.id, r.id));
  refrescar();
  invalidarCache(TAG_CONTENIDO);
  return { ok: true, message: `Se creó «${r.name}».` };
}

/** Cambia el nombre y la biografía. La dirección (slug) no cambia, para no romper los enlaces ya publicados. */
export async function editarComentarista(id: string, nombre: string, bio: string): Promise<Resultado> {
  await admin();
  const name = String(nombre ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 80) return { ok: false, message: "Escribe el nombre (de 2 a 80 letras)." };
  const texto = String(bio ?? "").trim().slice(0, 600);
  const filas = await db.update(authors).set({ name, bio: texto || null }).where(eq(authors.id, String(id))).returning({ id: authors.id });
  if (!filas.length) return { ok: false, message: "Esa firma ya no existe." };
  refrescar();
  return { ok: true, message: "Guardado." };
}

/** Pone en la firma una foto de la biblioteca (por el id del archivo, nunca una dirección suelta) o la quita (`null`). */
export async function fotoComentarista(id: string, activoId: string | null): Promise<Resultado> {
  await admin();
  let url: string | null = null;
  if (activoId !== null) {
    const [foto] = await db.select({ url: mediaAssets.url, kind: mediaAssets.kind }).from(mediaAssets).where(eq(mediaAssets.id, String(activoId))).limit(1);
    if (!foto || foto.kind !== "imagen") return { ok: false, message: "Elige una imagen de la biblioteca." };
    url = foto.url;
  }
  const [firma] = await db.update(authors).set({ avatarUrl: url }).where(eq(authors.id, String(id))).returning({ slug: authors.slug });
  if (!firma) return { ok: false, message: "Esa firma ya no existe." };
  // La foto sale en su página, en el directorio de columnistas y en sus notas: se renuevan las más recientes (las demás, en su próxima regeneración).
  const recientes = await db.select({ id: articles.id }).from(articles).where(and(eq(articles.authorId, String(id)), eq(articles.status, "publicado"))).orderBy(desc(articles.publishedAt)).limit(10);
  await revalidarNotas(recientes.map((r) => r.id));
  refrescar();
  invalidarCache(TAG_CONTENIDO);
  revalidatePath(`/autor/${firma.slug}`);
  revalidatePath("/categoria/columnistas");
  return { ok: true, message: url ? "Foto asignada." : "Foto quitada." };
}

/** Activa o inactiva una firma: inactiva, ya no sale al elegir autor de una nota (las notas que la llevan siguen firmadas con ella). */
export async function activarComentarista(id: string, activo: boolean): Promise<Resultado> {
  await admin();
  const filas = await db.update(authors).set({ active: !!activo }).where(eq(authors.id, String(id))).returning({ id: authors.id });
  if (!filas.length) return { ok: false, message: "Esa firma ya no existe." };
  refrescar();
  // El directorio público de columnistas solo lista las firmas activas: se actualiza al instante, sin esperar a la caché de 10 minutos.
  invalidarCache(TAG_CONTENIDO);
  revalidatePath("/categoria/columnistas");
  return { ok: true };
}

/**
 * Borra una firma. Si ya firma notas hay que decir a qué otra firma pasan (`pasarA`), para no dejarlas sin autor; su página redirige a la de esa
 * firma. La de una cuenta ACTIVA del panel no se puede eliminar de la base (el sistema la volvería a crear): se marca como borrada (dirección
 * `borrada-…`, inactiva), sale de la lista y de los selectores, y la cuenta sigue entrando igual.
 */
export async function borrarComentarista(id: string, pasarA?: string | null): Promise<Resultado> {
  await admin();
  const [a] = await db.select({ id: authors.id, slug: authors.slug, name: authors.name, cuentaActiva: users.active }).from(authors).leftJoin(users, eq(authors.userId, users.id)).where(eq(authors.id, String(id))).limit(1);
  if (!a) return { ok: false, message: "Esa firma ya no existe." };
  const [destino] = pasarA ? await db.select({ id: authors.id, slug: authors.slug, name: authors.name }).from(authors).where(eq(authors.id, String(pasarA))).limit(1) : [];
  if (pasarA && (!destino || destino.id === a.id)) return { ok: false, message: "Elige otra firma para recibir las notas." };
  const notas = await db.transaction(async (tx) => {
    // La fila se bloquea para que nadie le asigne notas entre el conteo y el borrado.
    await tx.select({ id: authors.id }).from(authors).where(eq(authors.id, a.id)).for("update");
    const suyas = await tx.select({ id: articles.id }).from(articles).where(eq(articles.authorId, a.id));
    if (suyas.length && !destino) return suyas;
    if (destino) {
      await tx.update(articles).set({ authorId: destino.id }).where(eq(articles.authorId, a.id));
      const desde = `/autor/${a.slug}`;
      const hacia = `/autor/${destino.slug}`;
      await tx.delete(redirects).where(eq(redirects.fromPath, hacia));
      await tx.update(redirects).set({ toPath: hacia }).where(eq(redirects.toPath, desde));
      await tx.insert(redirects).values({ fromPath: desde, toPath: hacia, statusCode: 301 }).onConflictDoUpdate({ target: redirects.fromPath, set: { toPath: hacia, statusCode: 301 } });
    }
    if (a.cuentaActiva) await tx.update(authors).set({ slug: `${PREFIJO_BORRADA}${a.id}`, active: false, avatarUrl: null, bio: null }).where(eq(authors.id, a.id));
    else await tx.delete(authors).where(eq(authors.id, a.id));
    return suyas;
  });
  if (notas.length && !destino) return { ok: false, message: `«${a.name}» firma ${notas.length} nota${notas.length === 1 ? "" : "s"}: elige a qué firma pasan.` };
  await revalidarNotas(notas.slice(0, 10).map((n) => n.id));
  refrescar();
  invalidarCache(TAG_CONTENIDO);
  revalidatePath(`/autor/${a.slug}`);
  revalidatePath("/categoria/columnistas");
  return { ok: true, message: destino && notas.length ? `Borrada. Sus ${notas.length} nota${notas.length === 1 ? "" : "s"} ahora las firma «${destino.name}».` : "Borrada." };
}
